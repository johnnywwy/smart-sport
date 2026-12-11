import type { ReactNode } from "react";
import { CollegeWorkspace } from "../components/college-workspace/CollegeWorkspace";
import "./CollegesPage.css";
export function CollegesPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  return (
    <section className="colleges-page">
      <header className="colleges-heading">
        <h1>院系专业</h1>
        {schoolPicker}
      </header>
      <CollegeWorkspace
        key={JSON.stringify([identityId, schoolId])}
        scope={{ identityId, schoolId }}
      />
    </section>
  );
}
