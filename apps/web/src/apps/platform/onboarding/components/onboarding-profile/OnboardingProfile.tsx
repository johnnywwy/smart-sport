import { Checkbox, CheckboxGroup, Label, ListBox, Select } from "@heroui/react";
import type { OnboardingProfile as Profile } from "@smart-sport/contracts";
import "./OnboardingProfile.css";

const stages = [
  { id: 1, name: "小学", years: [5, 6], defaultYears: 6 },
  { id: 2, name: "初中", years: [3, 4], defaultYears: 3 },
  { id: 3, name: "高中", years: [3], defaultYears: 3 },
  { id: 4, name: "大学", years: [3, 4, 5], defaultYears: 4 },
] as const;
export function OnboardingProfile({
  value,
  disabled,
  onChange,
}: {
  value: Pick<Profile, "stages" | "stageYears">;
  disabled: boolean;
  onChange: (value: Pick<Profile, "stages" | "stageYears">) => void;
}) {
  return (
    <div className="onboarding-profile">
      <CheckboxGroup
        aria-label="学校学段"
        value={value.stages.map(String)}
        isDisabled={disabled}
        onChange={(keys) => {
          const selected = stages.filter((stage) =>
            keys.includes(String(stage.id)),
          );
          onChange({
            stages: selected.map((stage) => stage.id),
            stageYears: Object.fromEntries(
              selected.map((stage) => [
                String(stage.id),
                value.stageYears[
                  String(stage.id) as keyof typeof value.stageYears
                ] ?? stage.defaultYears,
              ]),
            ),
          });
        }}
      >
        {stages.map((stage) => (
          <Checkbox key={stage.id} value={String(stage.id)}>
            <Checkbox.Content>
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <Label>{stage.name}</Label>
            </Checkbox.Content>
          </Checkbox>
        ))}
      </CheckboxGroup>
      <div className="onboarding-profile-years">
        {stages
          .filter((stage) => value.stages.includes(stage.id))
          .map((stage) => (
            <Select
              key={stage.id}
              aria-label={`${stage.name}学制`}
              isDisabled={disabled}
              value={String(
                value.stageYears[
                  String(stage.id) as keyof typeof value.stageYears
                ] ?? stage.defaultYears,
              )}
              onChange={(key) => {
                if (key)
                  onChange({
                    ...value,
                    stageYears: {
                      ...value.stageYears,
                      [stage.id]: Number(key),
                    },
                  });
              }}
            >
              <Label>{stage.name}学制</Label>
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {stage.years.map((year) => (
                    <ListBox.Item
                      key={year}
                      id={String(year)}
                      textValue={`${year}年制`}
                    >
                      {year}年制
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          ))}
      </div>
    </div>
  );
}
