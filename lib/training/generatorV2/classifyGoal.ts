import type {
  NormalizedV2Input,
  V2CapabilityEstimate,
  V2GoalClassification,
  V2LoadToleranceEstimate,
} from "./types.ts";

export function classifyGoal(input: {
  normalizedInput: NormalizedV2Input;
  capability: V2CapabilityEstimate;
  loadTolerance: V2LoadToleranceEstimate;
}): V2GoalClassification {
  void input;

  // TODO(v2): Build real goal classification after the v2 coaching model is designed.
  return {
    label: "v2_skeleton_unclassified",
    feasibilityRating: null,
    fitnessConfidence: null,
  };
}
