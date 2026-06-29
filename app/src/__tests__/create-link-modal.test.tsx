import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/* ── Mocks (hoisted) ────────────────────────────────────────────────── */

const mutationSpy = vi.fn().mockResolvedValue({ data: null });

vi.mock("@apollo/client", () => ({
  useMutation: () => [mutationSpy, { loading: false, error: undefined }],
  useQuery: () => ({
    data: undefined,
    loading: false,
    error: undefined,
  }),
  gql: (s: TemplateStringsArray) => s[0],
}));

vi.mock("@/lib/useHydrate", () => ({
  useHydrate: vi.fn(),
}));

vi.mock("@/lib/config", () => ({
  PUBLIC_HOST: "lnkify.io",
}));

vi.mock("recharts", () => ({
  AreaChart: () => null,
  Area: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => children,
}));

/* ── Real imports ───────────────────────────────────────────────────── */

import { CreateLinkModal } from "../app/dashboard/LinksScreen";

const editLink = {
  id: "link-1",
  short: "lnkify.io/test-link",
  dest: "https://example.com",
  clicks: 42,
  qrScans: 0,
  created: "Jun 1, 2025",
  domain: "lnkify.io",
  tags: [] as string[],
  badge: null,
};

/* ── Tests ──────────────────────────────────────────────────────────── */

describe("CreateLinkModal — create mode", () => {
  it("renders the create modal with correct title", () => {
    render(
      <MemoryRouter>
        <CreateLinkModal onClose={vi.fn()} onSaved={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Create short link")).toBeInTheDocument();
  });

  it("renders destination URL input", () => {
    const { container } = render(
      <MemoryRouter>
        <CreateLinkModal onClose={vi.fn()} onSaved={vi.fn()} />
      </MemoryRouter>,
    );
    const inputs = container.querySelectorAll("input");
    const destInput = Array.from(inputs).find((el) =>
      (el as HTMLInputElement).placeholder?.includes("your-long-url"),
    );
    expect(destInput).toBeTruthy();
  });

  it("shows 'Create link' on the save button", () => {
    render(
      <MemoryRouter>
        <CreateLinkModal onClose={vi.fn()} onSaved={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Create link")).toBeInTheDocument();
  });

  it("save button is disabled when URL field is empty", () => {
    render(
      <MemoryRouter>
        <CreateLinkModal onClose={vi.fn()} onSaved={vi.fn()} />
      </MemoryRouter>,
    );
    const btn = screen.getByText("Create link").closest("button");
    expect(btn).toBeDisabled();
  });

  it("renders a cancel button that calls onClose", () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <CreateLinkModal onClose={onClose} onSaved={vi.fn()} />
      </MemoryRouter>,
    );
    screen.getByText("Cancel").click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/* ── CreateLinkModal — edit mode (error / no data) ──────────────────── */

describe("CreateLinkModal — edit mode without data", () => {
  it("shows error state when editing but detail query returns no data", () => {
    render(
      <MemoryRouter>
        <CreateLinkModal
          onClose={vi.fn()}
          onSaved={vi.fn()}
          editLink={editLink}
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByText("Failed to load link details. Please try again."),
    ).toBeInTheDocument();
  });

  it("shows 'Edit link' title in error state", () => {
    render(
      <MemoryRouter>
        <CreateLinkModal
          onClose={vi.fn()}
          onSaved={vi.fn()}
          editLink={editLink}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("Edit link")).toBeInTheDocument();
  });

  it("close button (✕) calls onClose", () => {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <CreateLinkModal
          onClose={onClose}
          onSaved={vi.fn()}
          editLink={editLink}
        />
      </MemoryRouter>,
    );

    screen.getByText("✕").click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
