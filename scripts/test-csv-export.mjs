// Kiểm thử nhanh (node scripts/test-csv-export.mjs) cho chức năng xuất CSV/Anki (RFC 4180).
import {
  escapeCsvCell,
  parseQuizData,
  serializeQuizToCsv
} from "../src/core/quiz-parser.js";
import { SAMPLE_DECKS } from "../src/core/sample-decks.js";

let passed = 0;
let failed = 0;
function check(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ok  ${name}`);
  } else {
    failed++;
    console.log(`FAIL  ${name} ${extra}`);
  }
}

// Bộ parse RFC 4180 tối giản để kiểm chứng round-trip chính xác từng ô
function parseCsvRfc4180(input) {
  const text = input.startsWith("\uFEFF") ? input.slice(1) : input;
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (inQuotes) {
    throw new Error("Unterminated quoted field in CSV");
  }
  row.push(field);
  rows.push(row);
  return rows;
}

console.log("== escapeCsvCell (RFC 4180) ==");
check("plain text", escapeCsvCell("Xin chào Việt Nam") === "Xin chào Việt Nam");
check("null -> rỗng", escapeCsvCell(null) === "");
check("undefined -> rỗng", escapeCsvCell(undefined) === "");
check("number 0 -> '0'", escapeCsvCell(0) === "0");
check("comma được quote", escapeCsvCell("a, b") === '"a, b"');
check("double quote escape thành \"\"", escapeCsvCell('Nói "chào"') === '"Nói ""chào"""');
check("LF multiline được quote", escapeCsvCell("dòng 1\ndòng 2") === '"dòng 1\ndòng 2"');
check("CRLF multiline được quote", escapeCsvCell("dòng 1\r\ndòng 2") === '"dòng 1\r\ndòng 2"');
check("CR đơn được quote", escapeCsvCell("dòng 1\rdòng 2") === '"dòng 1\rdòng 2"');

console.log("== BOM & input rỗng ==");
check("quiz null -> rỗng", serializeQuizToCsv(null) === "");
const emptyBom = serializeQuizToCsv({ mainTopic: "Trống", questions: [] });
check("mặc định có UTF-8 BOM", emptyBom.startsWith("\uFEFF"));
check("header đúng thứ tự", emptyBom.slice(1) === "question,options,answer,explanation,topic,type");
const emptyNoBom = serializeQuizToCsv({ mainTopic: "Trống", questions: [] }, { bom: false });
check("bom:false không có BOM", !emptyNoBom.startsWith("\uFEFF"));
check("bom:false chỉ có header", emptyNoBom === "question,options,answer,explanation,topic,type");

console.log("== Multiple choice có dấu phẩy, ngoặc kép, tiếng Việt ==");
const mcQuiz = parseQuizData(
  {
    type: "multiple_choice",
    topic: "Lịch sử, Địa lí",
    questions: [
      {
        id: "Q1",
        question: 'Thuật ngữ "đổi mới" bắt đầu năm nào?',
        options: ["A. 1986, Đại hội VI", "B. 1975", "C. 1995", "D. 2000"],
        answer: "A. 1986, Đại hội VI",
        explanation: "Dòng 1: Đại hội VI.\nDòng 2: Tháng 12/1986."
      }
    ]
  },
  "lich-su.json"
);
const mcCsv = serializeQuizToCsv(mcQuiz);
check("MC có BOM", mcCsv.startsWith("\uFEFF"));
check("MC dùng CRLF ngăn dòng", mcCsv.includes("\r\n"));
const mcRows = parseCsvRfc4180(mcCsv);
check("MC có 2 dòng (header + 1 câu)", mcRows.length === 2);
check("MC question giữ nguyên dấu ngoặc kép", mcRows[1][0] === 'Thuật ngữ "đổi mới" bắt đầu năm nào?');
check("MC options ghép bằng \\n", mcRows[1][1] === "A. 1986, Đại hội VI\nB. 1975\nC. 1995\nD. 2000");
check("MC answer giữ dấu phẩy", mcRows[1][2] === "A. 1986, Đại hội VI");
check("MC explanation giữ multiline", mcRows[1][3] === "Dòng 1: Đại hội VI.\nDòng 2: Tháng 12/1986.");
check("MC topic giữ nguyên", mcRows[1][4] === "Lịch sử, Địa lí");
check("MC type đúng", mcRows[1][5] === "multiple_choice");

console.log("== Numeric 0 answer / falsy values ==");
const zeroQuiz = {
  mainTopic: "Toán",
  questions: [
    { question: "Giá trị của sin(0)?", answer: 0, explanation: "", type: "short_answer" }
  ]
};
const zeroRows = parseCsvRfc4180(serializeQuizToCsv(zeroQuiz, { bom: false }));
check("answer số 0 được giữ nguyên", zeroRows[1][2] === "0");

console.log("== Flashcard deck (front/back) ==");
const fcQuiz = parseQuizData(
  [
    { front: "Bonjour", back: "Xin chào", topic: "Tiếng Pháp" },
    { front: "Merci, beaucoup", back: 'Cảm ơn "rất nhiều"', topic: "Tiếng Pháp" }
  ],
  "french.json"
);
const fcRows = parseCsvRfc4180(serializeQuizToCsv(fcQuiz));
check("Flashcard có 3 dòng", fcRows.length === 3);
check("Flashcard row 1 front/back", fcRows[1][0] === "Bonjour" && fcRows[1][2] === "Xin chào");
check("Flashcard row 1 options rỗng", fcRows[1][1] === "");
check("Flashcard row 2 escape dấu phẩy & quote", fcRows[2][0] === "Merci, beaucoup" && fcRows[2][2] === 'Cảm ơn "rất nhiều"');

console.log("== Sample Decks (THPT 2026, Reading Cloze, Mixed Essay) ==");
const thptQuiz = parseQuizData(SAMPLE_DECKS[0].payload, "thpt.json");
const thptRows = parseCsvRfc4180(serializeQuizToCsv(thptQuiz));
check("THPT 2026 có 1 header + 6 câu", thptRows.length === 7);
const tfRow = thptRows[4]; // P2_1
check("THPT Phần II type true_false", tfRow[5] === "true_false");
check("THPT Phần II options gồm a) .. d)", tfRow[1].includes("a) ") && tfRow[1].includes("\nd) "));
check("THPT Phần II answer định dạng Đúng/Sai", tfRow[2] === "a) Đúng\nb) Sai\nc) Đúng\nd) Sai");
check("THPT Phần II topic có nhãn Phần II", tfRow[4] === "Vật lí - Phần II");

const clozeQuiz = parseQuizData(SAMPLE_DECKS[1].payload, "cloze.json");
const clozeRows = parseCsvRfc4180(serializeQuizToCsv(clozeQuiz));
check("Cloze có 1 header + 4 câu", clozeRows.length === 5);
check("Cloze question kèm passageTitle và passage", clozeRows[1][0].includes("Memo: Annual Product Launch Conference") && clozeRows[1][0].includes("Select the best word to fill in blank (22):"));

const mixedQuiz = parseQuizData(SAMPLE_DECKS[2].payload, "mixed.json");
const mixedRows = parseCsvRfc4180(serializeQuizToCsv(mixedQuiz));
check("Mixed có 1 header + 3 câu", mixedRows.length === 4);
check("Essay giữ nguyên bullet '-' và '+'", mixedRows[3][2].startsWith("- Ước lượng OLS") && mixedRows[3][2].includes("\n+ Cách khắc phục:"));
check("Essay type đúng", mixedRows[3][5] === "essay");

console.log(`\nKết quả: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
