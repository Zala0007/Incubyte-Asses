// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GateCamera } from "../src/features/GateCamera";

const scanner = vi.hoisted(() => ({ decode: vi.fn() }));
vi.mock("jsqr", () => ({ default: scanner.decode }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("starts the camera on demand, reads once and releases tracks after scanning or leaving", async () => {
  const stopTrack = vi.fn();
  const getUserMedia = vi.fn(async () => ({
    getTracks: () => [{ stop: stopTrack }],
  }));
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(2);
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(
    320,
  );
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(
    320,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  } as unknown as CanvasRenderingContext2D);
  scanner.decode
    .mockReturnValueOnce({ data: "ticket-reference" })
    .mockReturnValue(null);
  const onRead = vi.fn();
  const view = render(<GateCamera disabled={false} onRead={onRead} />);
  expect(getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
  await screen.findByRole("button", { name: "Stop camera" });
  expect(getUserMedia).toHaveBeenCalledWith({
    audio: false,
    video: { facingMode: { ideal: "environment" } },
  });
  await waitFor(() =>
    expect(onRead).toHaveBeenCalledExactlyOnceWith("ticket-reference"),
  );
  expect(stopTrack).toHaveBeenCalledTimes(1);
  expect(scanner.decode).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
  await screen.findByRole("button", { name: "Stop camera" });
  view.unmount();
  await waitFor(() => expect(stopTrack).toHaveBeenCalledTimes(2));
  expect(onRead).toHaveBeenCalledTimes(1);
});
