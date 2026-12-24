"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type { EditorNode, EditorEdge, WorkflowContext } from "@/lib/types";
import type { ReusableWorkflow } from "@/lib/workflows/projects";
import { fetchReusableWorkflows } from "@/lib/workflows/reusable-workflows";

interface EditorState {
  elements: EditorNode[];
  edges: EditorEdge[];
  selectedNode: EditorNode | null;
  context: WorkflowContext;
}

export type EditorAction =
  | { type: "LOAD_DATA"; payload: { elements: EditorNode[]; edges: EditorEdge[] } }
  | { type: "UPDATE_NODE"; payload: { nodeId: string; data: Partial<EditorNode["data"]> } }
  | { type: "ADD_NODE"; payload: EditorNode }
  | { type: "DELETE_NODE"; payload: { nodeId: string } }
  | { type: "SET_EDGES"; payload: EditorEdge[] }
  | { type: "SELECT_ELEMENT"; payload: EditorNode | null }
  | { type: "SET_CONTEXT"; payload: WorkflowContext | ((prev: WorkflowContext) => WorkflowContext) }
  | { type: "UNDO" }
  | { type: "REDO" };

interface HistoryState {
  history: EditorState[];
  currentIndex: number;
}

export type SidebarTab = "actions" | "settings" | "history";

interface EditorContextType {
  editor: EditorState;
  history: HistoryState;
  dispatch: React.Dispatch<EditorAction>;
  addNode: (node: EditorNode) => void;
  deleteNode: (nodeId: string) => void;
  updateNode: (nodeId: string, data: Partial<EditorNode["data"]>) => void;
  setEdges: (edges: EditorEdge[]) => void;
  selectNode: (node: EditorNode | null) => void;
  sidebarTab: SidebarTab;
  setSidebarTab: (tab: SidebarTab) => void;
  setContext: (ctx: WorkflowContext | ((prev: WorkflowContext) => WorkflowContext)) => void;
  dirty: boolean;
  markDirty: () => void;
  setDirty: (v: boolean) => void;
  workflowNames: Record<string, string>;
  projectId?: string;
  reusableWorkflows: ReusableWorkflow[];
  reusableWorkflowsLoading: boolean;
}

const EditorContext = createContext<EditorContextType | null>(null);

function buildContextSkeleton(nodes: EditorNode[]): WorkflowContext {
  const ctx: WorkflowContext = {};
  for (const node of nodes) {
    ctx[node.id] = {
      name: node.data.title,
      output: null,
      success: false,
      error: null,
    };
  }
  return ctx;
}

function rebuildContext(
  elements: EditorNode[],
  existing: WorkflowContext,
): WorkflowContext {
  const context: WorkflowContext = {};
  for (const node of elements) {
    context[node.id] = existing[node.id] ?? {
      name: node.data.title,
      output: null,
      success: false,
      error: null,
    };
  }
  return context;
}

function loadData(
  state: EditorState,
  payload: { elements: EditorNode[]; edges: EditorEdge[] },
): EditorState {
  return {
    ...state,
    elements: payload.elements,
    edges: payload.edges,
    context: buildContextSkeleton(payload.elements),
  };
}

function addNode(state: EditorState, node: EditorNode): EditorState {
  const elements = [...state.elements, node];
  return { ...state, elements, context: rebuildContext(elements, state.context) };
}

function deleteNode(state: EditorState, nodeId: string): EditorState {
  const elements = state.elements.filter((element) => element.id !== nodeId);
  return {
    ...state,
    elements,
    edges: state.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
    selectedNode: state.selectedNode?.id === nodeId ? null : state.selectedNode,
    context: rebuildContext(elements, state.context),
  };
}

function updateNode(
  state: EditorState,
  nodeId: string,
  data: Partial<EditorNode["data"]>,
): EditorState {
  return {
    ...state,
    elements: state.elements.map((element) =>
      element.id === nodeId ? { ...element, data: { ...element.data, ...data } } : element,
    ),
    selectedNode:
      state.selectedNode?.id === nodeId
        ? { ...state.selectedNode, data: { ...state.selectedNode.data, ...data } }
        : state.selectedNode,
  };
}

function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "LOAD_DATA":
      return loadData(state, action.payload);
    case "ADD_NODE":
      return addNode(state, action.payload);
    case "DELETE_NODE":
      return deleteNode(state, action.payload.nodeId);
    case "UPDATE_NODE":
      return updateNode(state, action.payload.nodeId, action.payload.data);
    case "SET_EDGES":
      return { ...state, edges: action.payload };
    case "SELECT_ELEMENT":
      return { ...state, selectedNode: action.payload };
    case "SET_CONTEXT":
      return {
        ...state,
        context:
          typeof action.payload === "function"
            ? action.payload(state.context)
            : action.payload,
      };
    default:
      return state;
  }
}

const initialEditorState: EditorState = {
  elements: [],
  edges: [],
  selectedNode: null,
  context: {},
};

const initialHistoryState: HistoryState = {
  history: [initialEditorState],
  currentIndex: 0,
};

export function EditorProvider({
  children,
  projectId,
}: {
  children: React.ReactNode;
  projectId?: string;
}) {
  const [editor, dispatch] = useReducer(editorReducer, initialEditorState);
  const [history, setHistory] = useState<HistoryState>(initialHistoryState);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("actions");
  const [dirty, setDirty] = useState(false);
  const [reusableWorkflows, setReusableWorkflows] = useState<ReusableWorkflow[]>([]);
  const [reusableWorkflowsLoaded, setReusableWorkflowsLoaded] = useState(false);
  const isUndoRedo = useRef(false);

  const needsReusableWorkflows = useMemo(
    () =>
      editor.elements.some(
        (node) => node.data.title === "Call Workflow" || node.data.title === "For Each",
      ),
    [editor.elements],
  );

  // The pickers and node cards share this list. Only fetched when the canvas
  // has a node that targets a reusable workflow, and cached for a minute.
  useEffect(() => {
    if (!needsReusableWorkflows) return;
    let cancelled = false;
    fetchReusableWorkflows()
      .then((workflows) => {
        if (!cancelled) setReusableWorkflows(workflows);
      })
      .catch(() => {
        /* the card falls back to the persisted name */
      })
      .finally(() => {
        if (!cancelled) setReusableWorkflowsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [needsReusableWorkflows]);

  const workflowNames = useMemo(
    () => Object.fromEntries(reusableWorkflows.map((workflow) => [workflow.id, workflow.name])),
    [reusableWorkflows],
  );

  const markDirty = useCallback(() => {
    setDirty(true);
  }, []);

  useEffect(() => {
    if (isUndoRedo.current) {
      isUndoRedo.current = false;
      return;
    }
    setHistory((prev) => {
      const newHistory = prev.history.slice(0, prev.currentIndex + 1);
      newHistory.push({ ...editor });
      return { history: newHistory, currentIndex: newHistory.length - 1 };
    });
  }, [editor]);

  const addNode = useCallback(
    (node: EditorNode) => {
      dispatch({ type: "ADD_NODE", payload: node });
    },
    [dispatch],
  );

  const deleteNode = useCallback(
    (nodeId: string) => {
      dispatch({ type: "DELETE_NODE", payload: { nodeId } });
    },
    [dispatch],
  );

  const updateNode = useCallback(
    (nodeId: string, data: Partial<EditorNode["data"]>) => {
      dispatch({ type: "UPDATE_NODE", payload: { nodeId, data } });
    },
    [dispatch],
  );

  const setEdges = useCallback(
    (edges: EditorEdge[]) => {
      dispatch({ type: "SET_EDGES", payload: edges });
    },
    [dispatch],
  );

  const selectNode = useCallback(
    (node: EditorNode | null) => {
      dispatch({ type: "SELECT_ELEMENT", payload: node });
    },
    [dispatch],
  );

  const setContext = useCallback(
    (ctx: WorkflowContext | ((prev: WorkflowContext) => WorkflowContext)) => {
      if (typeof ctx === "function") {
        dispatch({ type: "SET_CONTEXT", payload: ctx });
      } else {
        dispatch({ type: "SET_CONTEXT", payload: ctx });
      }
    },
    [dispatch],
  );

  return (
    <EditorContext.Provider
      value={{
        editor,
        history,
        dispatch,
        addNode,
        deleteNode,
        updateNode,
        setEdges,
        selectNode,
        sidebarTab,
        setSidebarTab,
        setContext,
        dirty,
        markDirty,
        setDirty,
        workflowNames,
        projectId,
        reusableWorkflows,
        reusableWorkflowsLoading: needsReusableWorkflows && !reusableWorkflowsLoaded,
      }}
    >
      {children}
    </EditorContext.Provider>
  );
}

export function useEditor() {
  const context = useContext(EditorContext);
  if (!context) {
    throw new Error("useEditor must be used within an EditorProvider");
  }
  return context;
}
