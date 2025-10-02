const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { PDFDocument } = require("pdf-lib");
const archiver = require("archiver");
const sharp = require("sharp");
const pdfjsLib = require("pdfjs-dist/es5/build/pdf.js");
const { createCanvas } = require("canvas");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static("public"));

const upload = multer({ dest: "uploads/" });

// Helper to delete uploaded files
function cleanFiles(files) {
  files.forEach(f => fs.unlink(f.path, () => {}));
}

// --- MERGE PDFs ---
app.post("/merge", upload.array("pdfs"), async (req, res) => {
  try {
    const mergedPdf = await PDFDocument.create();
    for (const file of req.files) {
      const pdfBytes = fs.readFileSync(file.path);
      const pdf = await PDFDocument.load(pdfBytes);
      const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
      copiedPages.forEach(p => mergedPdf.addPage(p));
    }
    const mergedBytes = await mergedPdf.save();
    cleanFiles(req.files);
    res.setHeader("Content-Type", "application/pdf");
    res.send(Buffer.from(mergedBytes));
  } catch (err) {
    console.log(err);
    res.status(500).send("Merge failed");
  }
});

// --- SPLIT PDFs ---
app.post("/split", upload.array("pdfs"), async (req, res) => {
  try {
    const zipPath = path.join(__dirname, "uploads", "split.zip");
    const output = fs.createWriteStream(zipPath);
    const archive = archiver("zip");
    archive.pipe(output);

    for (const file of req.files) {
      const pdfBytes = fs.readFileSync(file.path);
      const pdf = await PDFDocument.load(pdfBytes);
      for (let i = 0; i < pdf.getPageCount(); i++) {
        const newPdf = await PDFDocument.create();
        const [copied] = await newPdf.copyPages(pdf, [i]);
        newPdf.addPage(copied);
        const newBytes = await newPdf.save();
        archive.append(Buffer.from(newBytes), { name: `${file.originalname.replace(".pdf","")}_page${i+1}.pdf` });
      }
    }

    await archive.finalize();
    output.on("close", () => {
      res.download(zipPath, "split_pages.zip", () => fs.unlink(zipPath, () => {}));
      cleanFiles(req.files);
    });
  } catch (err) {
    console.log(err);
    res.status(500).send("Split failed");
  }
});

// --- CONVERT PDFs to PNG ---
app.post("/convert", upload.array("pdfs"), async (req, res) => {
  try {
    const zipPath = path.join(__dirname, "uploads", "converted.zip");
    const output = fs.createWriteStream(zipPath);
    const archive = archiver("zip");
    archive.pipe(output);

    for (const file of req.files) {
      const pdfData = new Uint8Array(fs.readFileSync(file.path));
      const pdf = await pdfjsLib.getDocument({ data: pdfData }).promise;
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 2 });
        const canvas = createCanvas(viewport.width, viewport.height);
        const ctx = canvas.getContext("2d");
        await page.render({ canvasContext: ctx, viewport }).promise;
        const buffer = canvas.toBuffer("image/png");
        archive.append(buffer, { name: `${file.originalname.replace(".pdf","")}_page${i}.png` });
      }
    }

    await archive.finalize();
    output.on("close", () => {
      res.download(zipPath, "converted_images.zip", () => fs.unlink(zipPath, () => {}));
      cleanFiles(req.files);
    });
  } catch (err) {
    console.log(err);
    res.status(500).send("Convert failed");
  }
});

// --- COMPRESS PDFs ---
app.post("/compress", upload.array("pdfs"), async (req, res) => {
  try {
    const mergedPdf = await PDFDocument.create();
    for (const file of req.files) {
      const pdfBytes = fs.readFileSync(file.path);
      const pdf = await PDFDocument.load(pdfBytes);
      const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
      copiedPages.forEach(p => mergedPdf.addPage(p));
    }
    const compressedBytes = await mergedPdf.save({ useObjectStreams: false, compress: true });
    cleanFiles(req.files);
    res.setHeader("Content-Type", "application/pdf");
    res.send(Buffer.from(compressedBytes));
  } catch (err) {
    console.log(err);
    res.status(500).send("Compress failed");
  }
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
