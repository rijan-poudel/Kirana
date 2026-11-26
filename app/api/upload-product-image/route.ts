import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { getProductUploadsDir } from "@/lib/paths";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const productId = formData.get("productId") as string | null;

    if (!file) {
      return NextResponse.json({ ok: false, error: "No image file provided" }, { status: 400 });
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ ok: false, error: "File must be an image" }, { status: 400 });
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ ok: false, error: "Image file exceeds 5MB limit" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Ensure upload dir exists in persistent storage
    const uploadsDir = getProductUploadsDir();
    await mkdir(uploadsDir, { recursive: true });

    // Determine extension
    let ext = ".webp";
    if (file.type === "image/jpeg" || file.type === "image/jpg") ext = ".jpg";
    else if (file.type === "image/png") ext = ".png";

    const cleanId = (productId || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const filename = cleanId
      ? `${cleanId}${ext}`
      : `prod-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${ext}`;

    const filePath = path.join(uploadsDir, filename);
    await writeFile(filePath, buffer);

    // Also copy to public/uploads/products in development if running locally
    if (process.env.NODE_ENV !== "production") {
      const publicUploads = path.join(process.cwd(), "public", "uploads", "products");
      if (publicUploads !== uploadsDir) {
        try {
          await mkdir(publicUploads, { recursive: true });
          await writeFile(path.join(publicUploads, filename), buffer);
        } catch {
          // Non-critical mirror
        }
      }
    }

    const imageUrl = `/uploads/products/${filename}?v=${Date.now()}`;
    return NextResponse.json({ ok: true, imageUrl });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json({ ok: false, error: (error as Error)?.message || "Failed to upload image" }, { status: 500 });
  }
}
