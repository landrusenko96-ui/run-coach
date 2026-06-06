import { RaceGoalForm } from "@/app/goal/RaceGoalForm";
import { PageHeader } from "@/components/PageHeader";

export default function GoalPage() {
  return (
    <>
      <PageHeader
        title="Goal"
        description="Save the race goal fields that the rebuilt generator will use later."
      />
      <RaceGoalForm />
    </>
  );
}
