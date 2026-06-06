import type {
  Profile,
  TypicalTrainingSurface,
} from "@/types/training";
import type { SaveTrainingEnvironmentInput } from "@/lib/db/profiles";

export type TrainingEnvironmentFormState = {
  flat_route_available: boolean;
  hills_available: boolean;
  track_available: boolean;
  treadmill_available: boolean;
  typical_training_surface: TypicalTrainingSurface | "";
};

export const typicalTrainingSurfaceOptions: {
  value: TypicalTrainingSurface;
  label: string;
}[] = [
  { value: "road", label: "Road" },
  { value: "trail", label: "Trail" },
  { value: "treadmill", label: "Treadmill" },
  { value: "mixed", label: "Mixed" },
  { value: "unknown", label: "Unknown" },
];

export const emptyTrainingEnvironmentForm: TrainingEnvironmentFormState = {
  flat_route_available: true,
  hills_available: false,
  track_available: false,
  treadmill_available: false,
  typical_training_surface: "road",
};

const typicalTrainingSurfaceValues = typicalTrainingSurfaceOptions.map(
  (option) => option.value,
);

export function profileToTrainingEnvironmentFormState(
  profile: Partial<Profile>,
): TrainingEnvironmentFormState {
  const typicalTrainingSurface = profile.typical_training_surface ?? "";

  return {
    flat_route_available: profile.flat_route_available !== false,
    hills_available: profile.hills_available === true,
    track_available: profile.track_available === true,
    treadmill_available: profile.treadmill_available === true,
    typical_training_surface: isTypicalTrainingSurface(typicalTrainingSurface)
      ? typicalTrainingSurface
      : "road",
  };
}

export function buildTrainingEnvironmentInput(
  form: Partial<TrainingEnvironmentFormState>,
): SaveTrainingEnvironmentInput {
  const typicalTrainingSurface =
    form.typical_training_surface === undefined ||
    form.typical_training_surface === ""
      ? "road"
      : form.typical_training_surface;

  if (!isTypicalTrainingSurface(typicalTrainingSurface)) {
    throw new Error("Choose a valid typical training surface.");
  }

  return {
    flat_route_available: form.flat_route_available !== false,
    hills_available: form.hills_available === true,
    track_available: form.track_available === true,
    treadmill_available: form.treadmill_available === true,
    typical_training_surface: typicalTrainingSurface,
  };
}

function isTypicalTrainingSurface(
  value: string,
): value is TypicalTrainingSurface {
  return typicalTrainingSurfaceValues.includes(
    value as TypicalTrainingSurface,
  );
}
