// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GateCamera } from "../src/features/GateCamera";

const scanner = vi.hoisted(() => ({ decode: vi.fn() }));
vi.mock("@zxing/browser", () => ({
  BrowserQRCodeReader: class {
    decodeFromStream = scanner.decode;
  },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("starts the camera on demand, reads once and releases tracks after scanning or leaving", async () => {
  const stopTrack = vi.fn();
  const stopReader = vi.fn();
  const getUserMedia = vi.fn(async () => ({
    getTracks: () => [{ stop: stopTrack }],
  }));
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  let scan: ((result: { getText: () => string }) => void) | undefined;
  scanner.decode.mockImplementation(async (_stream, _video, callback) => {
    scan = callback;
    return { stop: stopReader };
  });
  const onRead = vi.fn();
  const view = render(<GateCamera disabled={false} onRead={onRead} />);
  expect(getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
  await screen.findByRole("button", { name: "Stop camera" });
  expect(getUserMedia).toHaveBeenCalledWith({
    audio: false,
    video: { facingMode: { ideal: "environment" } },
  });
  act(() => {
    scan?.({ getText: () => "ticket-reference" });
    scan?.({ getText: () => "ticket-reference" });
  });
  expect(onRead).toHaveBeenCalledExactlyOnceWith("ticket-reference");
  expect(stopTrack).toHaveBeenCalledTimes(1);
  expect(stopReader).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
  await screen.findByRole("button", { name: "Stop camera" });
  view.unmount();
  await waitFor(() => expect(stopTrack).toHaveBeenCalledTimes(2));
  expect(stopReader).toHaveBeenCalledTimes(2);
});
