import type {
  NormalizedV2Input,
  V2CapabilityEstimate,
} from "./types.ts";

export function estimateCapability(
  input: NormalizedV2Input,
): V2CapabilityEstimate {
  // TODO(v2): Replace this placeholder with real capability estimation.
  const easyPaceSecPerKm = getPositivePace(input.runnerProfile.easy_pace_sec_per_km);

  if (easyPaceSecPerKm === null) {
    return {
      easyPaceSecPerKm: null,
      easyPaceRange: null,
    };
  }

  return {
    easyPaceSecPerKm,
    easyPaceRange: {
      minSecPerKm: Math.max(1, easyPaceSecPerKm - 15),
      maxSecPerKm: easyPaceSecPerKm + 45,
    },
  };
}

function getPositivePace(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value > 0 ? value : null;
}
