import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { DecisionsTable } from "@/components/decisions/DecisionsTable";
import { MOCK_AUDIT_LOG } from "@/lib/mock-data";

// Mock the mode context
vi.mock("@/lib/mode-context", () => ({
  useMode: () => ({ mode: "auditor", toggle: vi.fn() }),
  ModeProvider: ({ children }: { children: React.ReactNode }) => children,
}));

describe("DecisionsTable", () => {
  it("renders rows for each audit log entry", () => {
    render(<DecisionsTable data={MOCK_AUDIT_LOG} />);
    // Check that model names appear
    expect(screen.getAllByText("credit_champion").length).toBeGreaterThan(0);
  });

  it("shows empty state when data is empty", () => {
    render(<DecisionsTable data={[]} />);
    expect(screen.getByText("No governance decisions")).toBeInTheDocument();
  });

  it("renders decision badges", () => {
    render(<DecisionsTable data={MOCK_AUDIT_LOG} />);
    expect(screen.getAllByText("Promote").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Reject").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Review").length).toBeGreaterThan(0);
  });

  it("resets pagination when a verdict button is pressed", () => {
    const data = [
      ...Array.from({ length: 10 }, (_, i) => ({ ...MOCK_AUDIT_LOG[0], id: `filler-${i}`, decision: "promote" as const })),
      { ...MOCK_AUDIT_LOG[0], id: "rejected", model_name: "rejected_model", decision: "reject" as const },
    ];
    render(<DecisionsTable data={data} />);
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    const filters = screen.getByRole("group", { name: "Filter decisions by verdict" });
    const rejected = within(filters).getByRole("button", { name: /Rejected/ });
    fireEvent.click(rejected);
    expect(rejected).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("cell", { name: "rejected_model" })).toBeInTheDocument();
  });

  it("contains focus, switches linked panels, and restores focus to the opener", () => {
    const { container } = render(<DecisionsTable data={MOCK_AUDIT_LOG} />);
    const button = screen.getAllByRole("button", { name: "Open evidence drawer" })[0];
    const row = button.closest("tr")!;
    const originalOverflow = document.body.style.overflow;
    fireEvent.click(row);
    const dialog = screen.getByRole("dialog", { name: "Evidence Bundle" });
    expect(container).not.toContainElement(dialog);
    expect(dialog).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    const copy = within(dialog).getByRole("button", { name: "Copy Evidence JSON" });
    const overview = within(dialog).getByRole("tab", { name: "Auditor Overview" });
    const json = within(dialog).getByRole("tab", { name: "Raw Evidence JSON" });
    const overviewPanel = within(dialog).getByRole("tabpanel", { name: "Auditor Overview" });
    const jsonPanel = document.getElementById(json.getAttribute("aria-controls")!);
    expect(jsonPanel).toHaveAttribute("hidden");
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(overviewPanel).toHaveFocus();
    fireEvent.keyDown(overviewPanel, { key: "Tab" });
    expect(copy).toHaveFocus();

    overview.focus();
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    expect(json).toHaveFocus();
    expect(json).toHaveAttribute("aria-selected", "true");
    expect(overviewPanel).toHaveAttribute("hidden");
    expect(within(dialog).getByRole("tabpanel", { name: "Raw Evidence JSON" })).toBe(jsonPanel);
    copy.focus();
    fireEvent.keyDown(copy, { key: "Tab", shiftKey: true });
    expect(jsonPanel).toHaveFocus();

    fireEvent.keyDown(jsonPanel!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(row).toHaveFocus();
    expect(document.body.style.overflow).toBe(originalOverflow);

    fireEvent.click(button);
    expect(screen.getByRole("tab", { name: "Auditor Overview", selected: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close Evidence Drawer" }));
    expect(button).toHaveFocus();
  });
});
