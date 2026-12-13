import { Camera, ScanLine, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function GateCamera({
  disabled,
  onRead,
}: {
  disabled: boolean;
  onRead: (reference: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const active = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<"idle" | "requesting" | "scanning">(
    "idle",
  );
  const [error, setError] = useState("");
  useEffect(() => () => active.current?.abort(), []);

  function stop() {
    active.current?.abort();
    active.current = null;
    setPhase("idle");
  }

  async function start() {
    if (active.current) return;
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera is unavailable. Enter the booking reference below.");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setPhase("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      const release = () => stream.getTracks().forEach((track) => track.stop());
      if (signal.aborted) return release();
      signal.addEventListener("abort", release, { once: true });
      const { default: decodeQr } = await import("jsqr");
      if (signal.aborted) return;
      const preview = video.current;
      if (!preview) return stop();
      preview.srcObject = stream;
      signal.addEventListener(
        "abort",
        () => {
          preview.pause();
          preview.srcObject = null;
        },
        { once: true },
      );
      await preview.play();
      if (signal.aborted) return;

      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Camera frames cannot be read.");
      const timer = window.setInterval(() => {
        const { videoWidth, videoHeight, readyState } = preview;
        if (
          readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
          !videoWidth ||
          !videoHeight
        )
          return;
        const scale = Math.min(1, 640 / Math.max(videoWidth, videoHeight));
        const width = Math.max(1, Math.round(videoWidth * scale));
        const height = Math.max(1, Math.round(videoHeight * scale));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        context.drawImage(preview, 0, 0, width, height);
        const frame = context.getImageData(0, 0, width, height);
        const result = decodeQr(frame.data, width, height);
        if (result?.data) {
          stop();
          onRead(result.data);
        }
      }, 150);
      signal.addEventListener("abort", () => window.clearInterval(timer), {
        once: true,
      });
      setPhase("scanning");
    } catch (cause) {
      if (signal.aborted) return;
      const denied = cause instanceof Error && cause.name === "NotAllowedError";
      setError(
        denied
          ? "Camera access was denied. Enter the booking reference below."
          : "Camera is unavailable. Enter the booking reference below.",
      );
      stop();
    }
  }

  return (
    <>
      <div className="gate-viewfinder">
        <video
          ref={video}
          muted
          playsInline
          className={phase === "scanning" ? "is-scanning" : ""}
        />
        <div className="gate-scan-frame" aria-hidden="true">
          {phase !== "scanning" && <ScanLine size={38} strokeWidth={1.5} />}
          {phase === "scanning" && <span />}
        </div>
        <p>
          {phase === "scanning"
            ? "Center the ticket QR code in the frame"
            : "Scan a ticket QR code"}
        </p>
      </div>
      <div className="gate-camera-action">
        {phase === "idle" ? (
          <button
            type="button"
            className="button outline"
            disabled={disabled}
            onClick={() => void start()}
          >
            <Camera size={17} aria-hidden /> Start camera
          </button>
        ) : (
          <button type="button" className="button outline" onClick={stop}>
            <Square size={15} aria-hidden />{" "}
            {phase === "requesting" ? "Cancel camera request" : "Stop camera"}
          </button>
        )}
        {error && <p role="status">{error}</p>}
      </div>
    </>
  );
}
