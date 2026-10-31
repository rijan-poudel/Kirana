import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { getProductUploadsDir } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> }
) {
  const { filename } = await params;
  if (!filename) {
    return new NextResponse("Not Found", { status: 404 });
  }

  // Sanitize filename to prevent directory traversal
  const safeFilename = path.basename(filename).replace(/[^a-zA-Z0-9_.-]/g, "");
  if (!safeFilename) {
    return new NextResponse("Bad Request", { status: 400 });
  }

  // 1. Check persistent uploads dir
  let filePath = path.join(getProductUploadsDir(), safeFilename);
  if (!fs.existsSync(filePath)) {
    // 2. Fallback to public/uploads/products
    const publicFallback = path.join(process.cwd(), "public", "uploads", "products", safeFilename);
    if (fs.existsSync(publicFallback)) {
      filePath = publicFallback;
    } else {
      return new NextResponse("Not Found", { status: 404 });
    }
  }

  try {
    const stat = fs.statSync(filePath);
    const stream = fs.createReadStream(filePath);
    const ext = path.extname(safeFilename).toLowerCase();
    const contentType =
      ext === ".webp"
        ? "image/webp"
        : ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".png"
        ? "image/png"
        : "application/octet-stream";

    // Convert node readstream to web readable stream
    const webStream = new ReadableStream({
      start(controller) {
        stream.on("data", (chunk) => controller.enqueue(chunk));
        stream.on("end", () => controller.close());
        stream.on("error", (err) => controller.error(err));
      },
    });

    return new NextResponse(webStream, {
      headers: {
        "Content-Type": contentType,
        "Content-Length": stat.size.toString(),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error("Failed to stream product image:", error);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
