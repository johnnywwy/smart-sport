import type {
  ImportMutationResult,
  ImportPreview,
} from "@smart-sport/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ImportWizard, type ImportWizardProps } from "./ImportWizard";
import { importFeatureMeta } from "./import-state";

const handlers = {
  onSelectFile: () => {},
  onClearFile: () => {},
  onUpload: () => {},
  onConfirm: () => {},
  onBack: () => {},
  onUndo: () => {},
  onDownloadFailures: () => {},
  onRestart: () => {},
  onExit: () => {},
};

const base: Omit<ImportWizardProps, "step"> = {
  meta: importFeatureMeta.student,
  file: null,
  preview: null,
  result: null,
  undoResult: null,
  busy: false,
  error: null,
  ...handlers,
};

const preview: ImportPreview = {
  feature: "student",
  filename: "学生名单.xlsx",
  extension: "xlsx",
  total: 2,
  valid: 2,
  invalid: 0,
  duplicate: 0,
  rows: [
    { row: 2, status: "valid", values: { 姓名: "张三" }, errors: [] },
    { row: 3, status: "valid", values: { 姓名: "李四" }, errors: [] },
  ],
};

const result: ImportMutationResult = {
  id: "01900000-0000-7000-8000-000000000123",
  version: 0,
  failedCount: 0,
  resultFileId: null,
};

it("上传步骤展示模板必填列与上传动作", () => {
  const html = renderToStaticMarkup(<ImportWizard {...base} step="upload" />);
  expect(html).toContain("批量导入学生");
  expect(html).toContain("学号");
  expect(html).toContain("证件号");
  expect(html).toContain("上传并核对数据");
});

it("核对步骤展示总计与确认行数，结果步骤提供撤销入口", () => {
  const previewHtml = renderToStaticMarkup(
    <ImportWizard {...base} step="preview" preview={preview} />,
  );
  expect(previewHtml).toContain("可导入 2");
  expect(previewHtml).toContain("确认导入可用的 2 行");

  const resultHtml = renderToStaticMarkup(
    <ImportWizard {...base} step="result" result={result} />,
  );
  expect(resultHtml).toContain("撤销本批");
  expect(resultHtml).toContain("继续导入其他文件");
  expect(resultHtml).not.toContain("下载失败行");
});

it("存在失败行时结果步骤提供失败行文件下载", () => {
  const html = renderToStaticMarkup(
    <ImportWizard
      {...base}
      step="result"
      result={{
        ...result,
        failedCount: 2,
        resultFileId: "01900000-0000-7000-8000-000000000456",
      }}
    />,
  );
  expect(html).toContain("本批 2 行未能写入");
  expect(html).toContain("下载失败行");
});
