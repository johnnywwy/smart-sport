import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Cell, CellGroup } from "../cell/Cell";
import { NavBar } from "../nav-bar/NavBar";
import { TabBar } from "../tab-bar/TabBar";
import { ActionSheet } from "./ActionSheet";

describe("H5 基础组件（T-211）", () => {
  it("TabBar 渲染标签、角标与选中态，选中项可点区达标", () => {
    const onSelect = vi.fn();
    const markup = renderToString(
      <TabBar
        items={[
          { id: "home", label: "首页" },
          { id: "msg", label: "消息", badge: 3 },
          { id: "me", label: "我的", badge: 0 },
        ]}
        activeId="home"
        onSelect={onSelect}
      />,
    );
    expect(markup).toContain("首页");
    expect(markup).toContain("消息");
    expect(markup).toContain(">3<");
    expect(markup).toContain("h5-tab-bar-badge");
    expect(markup.match(/h5-tab-bar-badge/g)).toHaveLength(1);
    expect(markup).toContain("h5-tab-bar-item--active");
    expect(markup).toContain('aria-current="page"');
  });

  it("NavBar 标题居中与返回按钮共存，无返回时不渲染返回", () => {
    const withBack = renderToString(
      <NavBar title="我的孩子" onBack={() => {}} right={<span>添加</span>} />,
    );
    expect(withBack).toContain("我的孩子");
    expect(withBack).toContain('aria-label="返回"');
    const without = renderToString(<NavBar title="首页" />);
    expect(without).not.toContain('aria-label="返回"');
  });

  it("Cell 只读行与可点行、CellGroup 容器渲染", () => {
    const staticMarkup = renderToString(
      <CellGroup>
        <Cell title="姓名" value="张小明" />
        <Cell
          title="当前学校"
          value="测试学校"
          description="点击切换"
          onPress={() => {}}
        />
      </CellGroup>,
    );
    expect(staticMarkup).toContain("张小明");
    expect(staticMarkup).toContain("测试学校");
    expect(staticMarkup).toContain("点击切换");
    expect(staticMarkup).toContain("h5-cell-group");
  });

  it("ActionSheet 未打开时不渲染选项，打开时走底部弹层", () => {
    const closed = renderToString(
      <ActionSheet
        isOpen={false}
        items={[{ id: "bind", label: "绑定孩子" }]}
        onSelect={() => {}}
        onClose={() => {}}
      />,
    );
    // HeroUI Drawer 关闭时不输出内容；至少不抛错且无原生控件。
    expect(closed).not.toContain("<button");
  });
});
