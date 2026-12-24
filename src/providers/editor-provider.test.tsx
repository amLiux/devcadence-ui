import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { EditorProvider, useEditor } from "./editor-provider";
import { fetchReusableWorkflows } from "@/lib/workflows/reusable-workflows";
import type { EditorNode } from "@/lib/types";

vi.mock("@/lib/workflows/reusable-workflows", () => ({
  fetchReusableWorkflows: vi.fn(),
}));

const fetchReusableWorkflowsMock = vi.mocked(fetchReusableWorkflows);

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <EditorProvider projectId="proj-1">{children}</EditorProvider>
);

function editorNode(title: string): EditorNode {
  return {
    id: "node-1",
    type: "cardNode",
    position: { x: 0, y: 0 },
    data: {
      title,
      description: "",
      type: "Action",
      completed: false,
      current: false,
      metadata: {},
    },
  };
}

beforeEach(() => {
  fetchReusableWorkflowsMock.mockReset();
  fetchReusableWorkflowsMock.mockResolvedValue([
    {
      id: "wf-sub",
      name: "Obtener un feed RSS",
      projectId: "proj-1",
      projectName: "personal",
      isShared: false,
    },
  ]);
});

describe("EditorProvider reusable workflows", () => {
  it.each(["Call Workflow", "For Each"])(
    "loads reusable workflows when the canvas has a %s node",
    async (title) => {
      const { result } = renderHook(() => useEditor(), { wrapper });
      expect(fetchReusableWorkflowsMock).not.toHaveBeenCalled();
      expect(result.current.reusableWorkflowsLoading).toBe(false);

      act(() => {
        result.current.addNode(editorNode(title));
      });

      await waitFor(() => {
        expect(result.current.reusableWorkflows).toHaveLength(1);
        expect(result.current.reusableWorkflowsLoading).toBe(false);
      });
      expect(fetchReusableWorkflowsMock).toHaveBeenCalledTimes(1);
      expect(result.current.workflowNames["wf-sub"]).toBe("Obtener un feed RSS");
    },
  );

  it("does not fetch for nodes that do not target a sub-workflow", () => {
    const { result } = renderHook(() => useEditor(), { wrapper });

    act(() => {
      result.current.addNode(editorNode("Transform Data"));
    });

    expect(fetchReusableWorkflowsMock).not.toHaveBeenCalled();
    expect(result.current.reusableWorkflowsLoading).toBe(false);
  });
});
