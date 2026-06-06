import { HistoricalRaceResultsForm } from "@/app/profile/HistoricalRaceResultsForm";
import { PlanInputAuditPanel } from "@/app/profile/PlanInputAuditPanel";
import { StravaHistoryPanel } from "@/app/profile/StravaHistoryPanel";
import { TrainingEnvironmentForm } from "@/app/profile/TrainingEnvironmentForm";
import { TrainingPhysiologyForm } from "@/app/profile/TrainingPhysiologyForm";
import { TrainingScheduleForm } from "@/app/profile/TrainingScheduleForm";
import { PageHeader } from "@/components/PageHeader";

export default function ProfilePage() {
  return (
    <>
      <PageHeader
        title="Profile"
        description="Save profile-owned inputs for the rebuilt generator."
      />
      <TrainingScheduleForm />
      <div className="mt-6">
        <TrainingEnvironmentForm />
      </div>
      <div className="mt-6">
        <TrainingPhysiologyForm />
      </div>
      <div className="mt-6">
        <HistoricalRaceResultsForm />
      </div>
      <div className="mt-6">
        <StravaHistoryPanel />
      </div>
      <div className="mt-6">
        <PlanInputAuditPanel />
      </div>
    </>
  );
}
