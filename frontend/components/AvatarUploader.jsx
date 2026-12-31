"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Trash2, UserRound } from "lucide-react";
import { StatusMessage } from "@/components/ui";

const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("We could not read that image. Please try another file."));
    reader.readAsDataURL(file);
  });
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("That image could not be opened. Please choose a valid image."));
    image.src = source;
  });
}

async function cropAvatar(file) {
  if (!ALLOWED_TYPES.has(file.type)) throw new Error("Choose a JPG, PNG, or WebP image.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("Choose an image smaller than 5 MB.");
  const source = await readFile(file);
  const image = await loadImage(source);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  if (!side) throw new Error("That image has no readable dimensions.");
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image processing is unavailable in this browser.");
  context.fillStyle = "#14251b";
  context.fillRect(0, 0, 512, 512);
  const sx = (image.naturalWidth - side) / 2;
  const sy = (image.naturalHeight - side) / 2;
  context.drawImage(image, sx, sy, side, side, 0, 0, 512, 512);
  const output = canvas.toDataURL("image/jpeg", 0.82);
  if (output.length > 1_600_000) throw new Error("The processed image is too large. Please choose a simpler image.");
  return output;
}

export default function AvatarUploader({ value, onChange }) {
  const inputRef = useRef(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");

  const selectFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setProcessing(true);
    setError("");
    try {
      onChange(await cropAvatar(file));
    } catch (requestError) {
      setError(requestError.message || "We could not process that image.");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="avatar-uploader">
      <div className="avatar-preview">{value ? <img src={value} alt="Profile avatar preview" /> : <UserRound size={28} strokeWidth={1.3} />}</div>
      <div className="avatar-upload-controls">
        <div className="avatar-upload-actions">
          <button className="button button-outline button-small" type="button" onClick={() => inputRef.current?.click()} disabled={processing}>
            {processing ? <Loader2 className="spin-icon" size={14} /> : <Camera size={14} />}{processing ? "Processing…" : value ? "Change photo" : "Upload photo"}
          </button>
          {value && <button className="text-link" type="button" onClick={() => onChange(null)} disabled={processing}><Trash2 size={13} /> Remove</button>}
        </div>
        <input ref={inputRef} className="avatar-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={selectFile} aria-label="Choose profile picture" />
        <p>JPG, PNG, or WebP · max 5 MB · center-cropped to 512 × 512</p>
        <StatusMessage>{error}</StatusMessage>
      </div>
    </div>
  );
}
