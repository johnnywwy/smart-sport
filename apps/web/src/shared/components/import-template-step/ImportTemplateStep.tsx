import { Chip } from "@heroui/react";
import type { ImportFeatureMeta } from "../import-wizard/import-state";
import "./ImportTemplateStep.css";

export function ImportTemplateStep({ meta }: { meta: ImportFeatureMeta }) {
  return (
    <section className="import-template-step" aria-label="导入模板说明">
      <div className="import-template-columns">
        <span className="import-template-caption">必填列</span>
        <div className="import-template-chips">
          {meta.templateColumns.map((column) => (
            <Chip key={column} color="accent" variant="soft">
              <Chip.Label>{column}</Chip.Label>
            </Chip>
          ))}
        </div>
      </div>
      {meta.optionalColumns.length > 0 && (
        <div className="import-template-columns">
          <span className="import-template-caption">可选列</span>
          <div className="import-template-chips">
            {meta.optionalColumns.map((column) => (
              <Chip key={column} variant="soft">
                <Chip.Label>{column}</Chip.Label>
              </Chip>
            ))}
          </div>
        </div>
      )}
      <div className="import-template-rules">
        <span className="import-template-caption">填写规则</span>
        <ol>
          {meta.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
          <li>
            仅支持 .xlsx，最多 10,000 行，单个文件不超过 20 MB；.xls
            老格式请先另存为 .xlsx。
          </li>
          <li>确认之前不会写入任何数据，可以放心上传核对。</li>
        </ol>
      </div>
    </section>
  );
}
