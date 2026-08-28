"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { strToU8, zipSync } from "fflate";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useUpdateNodeInternals,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
  type OnSelectionChangeParams,
} from "@xyflow/react";
import {
  Box,
  Braces,
  Cable,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Clock3,
  Code2,
  Copy,
  Database,
  Download,
  FileCode2,
  Gauge,
  GitBranch,
  LogIn,
  Layers3,
  MemoryStick,
  Minus,
  PanelLeft,
  Play,
  Plus,
  RefreshCcw,
  Redo2,
  Search,
  Settings2,
  Sparkles,
  SquareFunction,
  Trash2,
  Undo2,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";

type PortDirection = "input" | "output";
type CircuitType = "io" | "combinational" | "sequential";
type BlockKind =
  | "boundary-input"
  | "boundary-output"
  | "logic"
  | "storage"
  | "ip"
  | "custom";
type Severity = "error" | "warning" | "info";
type BuildState = "ready" | "running" | "passed" | "failed";

interface PortDefinition {
  id: string;
  name: string;
  direction: PortDirection;
  width: number;
  required?: boolean;
  role?: "clock" | "reset" | "data" | "control";
}

interface BlockData extends Record<string, unknown> {
  title: string;
  instanceName: string;
  moduleName: string;
  libraryKey: string;
  kind: BlockKind;
  circuitType: CircuitType;
  operation: string;
  latency: number;
  description: string;
  accent: string;
  ports: PortDefinition[];
}

type DesignNode = Node<BlockData, "rtlBlock">;
type DesignEdge = Edge;

interface Diagnostic {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
}

interface Artifact {
  name: string;
  code: string;
}

interface GraphSnapshot {
  nodes: DesignNode[];
  edges: DesignEdge[];
  selectedNodeId: string;
}

interface LibraryItem {
  key: string;
  label: string;
  summary: string;
  category: string;
  icon: LucideIcon;
  data: Omit<BlockData, "ports"> & { ports: PortDefinition[] };
}

const edgeStyle = {
  stroke: "#8da6ff",
  strokeWidth: 2,
};

function edgePresentation(
  role: PortDefinition["role"] = "data",
  width = 1,
  name = "signal",
) {
  const color =
    role === "clock"
      ? "#f8c15c"
      : role === "reset"
        ? "#ff7d95"
        : role === "control"
          ? "#c693ff"
          : "#82a7ff";
  return {
    type: "step",
    className: "signal-edge signal-edge-" + role,
    interactionWidth: 32,
    animated: role === "clock",
    style: {
      stroke: color,
      strokeWidth: role === "data" && width > 1 ? 2.4 : 1.8,
      strokeDasharray:
        role === "clock" ? "7 4" : role === "reset" ? "3 3" : undefined,
    },
    markerEnd: { type: MarkerType.ArrowClosed, color },
    label: role === "data" && width > 1 ? name + " [" + width + "]" : name,
    labelStyle: {
      fill: color,
      fontSize: 8,
      fontFamily: "var(--font-geist-mono)",
      fontWeight: 650,
    },
    labelBgStyle: {
      fill: "#11192b",
      fillOpacity: 0.94,
      stroke: "#2b3650",
      strokeWidth: 1,
    },
    labelBgPadding: [5, 3] as [number, number],
    labelBgBorderRadius: 3,
  };
}

function createMuxLibraryItem(inputCount: 2 | 4 | 8): LibraryItem {
  const selectWidth = Math.ceil(Math.log2(inputCount));
  const dataPorts: PortDefinition[] = Array.from(
    { length: inputCount },
    (_, index) => ({
      id: "d" + index,
      name: "d" + index,
      direction: "input",
      width: 16,
      required: true,
      role: "data",
    }),
  );

  return {
    key: "mux" + inputCount,
    label: inputCount + ":1 Mux",
    summary: inputCount + "개 입력 중 하나 선택",
    category: "Logic",
    icon: GitBranch,
    data: {
      title: inputCount + ":1 Mux",
      instanceName: "u_mux" + inputCount,
      moduleName: "mux" + inputCount,
      libraryKey: "mux" + inputCount,
      kind: "logic",
      circuitType: "combinational",
      operation: "Y = D[SEL] · SEL " + selectWidth + "b",
      latency: 0,
      description:
        selectWidth +
        "비트 sel 값에 따라 d0부터 d" +
        (inputCount - 1) +
        " 중 하나를 출력합니다.",
      accent:
        inputCount === 2
          ? "#f7b955"
          : inputCount === 4
            ? "#f59e78"
            : "#e58bd4",
      ports: [
        ...dataPorts,
        {
          id: "sel",
          name: "sel",
          direction: "input",
          width: selectWidth,
          required: true,
          role: "control",
        },
        {
          id: "y",
          name: "y",
          direction: "output",
          width: 16,
          required: true,
          role: "data",
        },
      ],
    },
  };
}

const libraryItems: LibraryItem[] = [
  {
    key: "top-input",
    label: "Top Input",
    summary: "외부 입력 포트",
    category: "I/O",
    icon: LogIn,
    data: {
      title: "Top Input",
      instanceName: "input_0",
      moduleName: "top_input",
      libraryKey: "top-input",
      kind: "boundary-input",
      circuitType: "io",
      operation: "TOP → SIGNAL",
      latency: 0,
      description: "Top-level 입력 신호입니다.",
      accent: "#63e6be",
      ports: [
        { id: "out", name: "signal_in", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
  {
    key: "top-output",
    label: "Top Output",
    summary: "외부 출력 포트",
    category: "I/O",
    icon: PanelLeft,
    data: {
      title: "Top Output",
      instanceName: "output_0",
      moduleName: "top_output",
      libraryKey: "top-output",
      kind: "boundary-output",
      circuitType: "io",
      operation: "SIGNAL → TOP",
      latency: 0,
      description: "Top-level 출력 신호입니다.",
      accent: "#ffd166",
      ports: [
        { id: "in", name: "signal_out", direction: "input", width: 16, required: true, role: "data" },
      ],
    },
  },
  {
    key: "register",
    label: "Register",
    summary: "1-cycle 데이터 저장",
    category: "Storage",
    icon: MemoryStick,
    data: {
      title: "Register",
      instanceName: "u_register",
      moduleName: "register",
      libraryKey: "register",
      kind: "storage",
      circuitType: "sequential",
      operation: "Q ← D  @ clk↑",
      latency: 1,
      description: "매 상승 에지에서 입력 데이터를 저장합니다.",
      accent: "#9b8cff",
      ports: [
        { id: "clk", name: "clk", direction: "input", width: 1, required: true, role: "clock" },
        { id: "rst_n", name: "rst_n", direction: "input", width: 1, required: true, role: "reset" },
        { id: "d", name: "d", direction: "input", width: 16, required: true, role: "data" },
        { id: "q", name: "q", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
  {
    key: "accumulator",
    label: "Accumulator",
    summary: "입력값 누적",
    category: "Storage",
    icon: Database,
    data: {
      title: "Accumulator",
      instanceName: "u_acc",
      moduleName: "accumulator",
      libraryKey: "accumulator",
      kind: "storage",
      circuitType: "sequential",
      operation: "Q ← Q + DATA",
      latency: 1,
      description: "reset 시 0으로 초기화하고 매 clock마다 data_in을 누적합니다.",
      accent: "#4fd1c5",
      ports: [
        { id: "clk", name: "clk", direction: "input", width: 1, required: true, role: "clock" },
        { id: "rst_n", name: "rst_n", direction: "input", width: 1, required: true, role: "reset" },
        { id: "data_in", name: "data_in", direction: "input", width: 16, required: true, role: "data" },
        { id: "data_out", name: "data_out", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
  {
    key: "adder",
    label: "Adder",
    summary: "두 입력의 합",
    category: "Logic",
    icon: Plus,
    data: {
      title: "Adder",
      instanceName: "u_adder",
      moduleName: "adder",
      libraryKey: "adder",
      kind: "logic",
      circuitType: "combinational",
      operation: "Y = A + B",
      latency: 0,
      description: "두 입력을 조합 논리로 더합니다.",
      accent: "#ff8b67",
      ports: [
        { id: "a", name: "a", direction: "input", width: 16, required: true, role: "data" },
        { id: "b", name: "b", direction: "input", width: 16, required: true, role: "data" },
        { id: "y", name: "y", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
  createMuxLibraryItem(2),
  createMuxLibraryItem(4),
  createMuxLibraryItem(8),
  {
    key: "counter",
    label: "Counter",
    summary: "Enable 가능한 카운터",
    category: "Storage",
    icon: Gauge,
    data: {
      title: "Counter",
      instanceName: "u_counter",
      moduleName: "counter",
      libraryKey: "counter",
      kind: "storage",
      circuitType: "sequential",
      operation: "Q ← Q + 1  when EN",
      latency: 1,
      description: "enable이 1일 때 매 clock마다 1씩 증가합니다.",
      accent: "#76a9fa",
      ports: [
        { id: "clk", name: "clk", direction: "input", width: 1, required: true, role: "clock" },
        { id: "rst_n", name: "rst_n", direction: "input", width: 1, required: true, role: "reset" },
        { id: "enable", name: "enable", direction: "input", width: 1, required: true, role: "control" },
        { id: "count", name: "count", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
  {
    key: "sync-fifo",
    label: "Synchronous FIFO",
    summary: "16-entry ready/full queue",
    category: "IP",
    icon: Database,
    data: {
      title: "Synchronous FIFO",
      instanceName: "u_fifo",
      moduleName: "sync_fifo",
      libraryKey: "sync-fifo",
      kind: "ip",
      circuitType: "sequential",
      operation: "PUSH / POP · DEPTH 16",
      latency: 1,
      description:
        "하나의 clock domain에서 동작하는 16-entry FIFO입니다. full과 empty 상태를 제공합니다.",
      accent: "#00c2ff",
      ports: [
        { id: "clk", name: "clk", direction: "input", width: 1, required: true, role: "clock" },
        { id: "rst_n", name: "rst_n", direction: "input", width: 1, required: true, role: "reset" },
        { id: "wr_en", name: "wr_en", direction: "input", width: 1, required: true, role: "control" },
        { id: "rd_en", name: "rd_en", direction: "input", width: 1, required: true, role: "control" },
        { id: "din", name: "din", direction: "input", width: 16, required: true, role: "data" },
        { id: "dout", name: "dout", direction: "output", width: 16, required: true, role: "data" },
        { id: "full", name: "full", direction: "output", width: 1, required: false, role: "control" },
        { id: "empty", name: "empty", direction: "output", width: 1, required: false, role: "control" },
      ],
    },
  },
  {
    key: "single-port-ram",
    label: "Single-port RAM",
    summary: "256 × 16 synchronous memory",
    category: "IP",
    icon: MemoryStick,
    data: {
      title: "Single-port RAM",
      instanceName: "u_ram",
      moduleName: "single_port_ram",
      libraryKey: "single-port-ram",
      kind: "ip",
      circuitType: "sequential",
      operation: "MEM[ADDR] ↔ DIN / DOUT",
      latency: 1,
      description:
        "동기식 read와 write를 제공하는 256 × 16 single-port memory입니다.",
      accent: "#22c55e",
      ports: [
        { id: "clk", name: "clk", direction: "input", width: 1, required: true, role: "clock" },
        { id: "we", name: "we", direction: "input", width: 1, required: true, role: "control" },
        { id: "addr", name: "addr", direction: "input", width: 8, required: true, role: "data" },
        { id: "din", name: "din", direction: "input", width: 16, required: true, role: "data" },
        { id: "dout", name: "dout", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
  {
    key: "cdc-sync",
    label: "2-FF CDC Synchronizer",
    summary: "Single-bit clock-domain crossing",
    category: "IP",
    icon: Cable,
    data: {
      title: "2-FF CDC Synchronizer",
      instanceName: "u_cdc",
      moduleName: "cdc_sync",
      libraryKey: "cdc-sync",
      kind: "ip",
      circuitType: "sequential",
      operation: "ASYNC → FF1 → FF2",
      latency: 2,
      description:
        "비동기 single-bit 신호를 두 단계 flip-flop으로 동기화합니다. multi-bit bus에는 사용하지 않습니다.",
      accent: "#e879f9",
      ports: [
        { id: "clk", name: "clk", direction: "input", width: 1, required: true, role: "clock" },
        { id: "rst_n", name: "rst_n", direction: "input", width: 1, required: true, role: "reset" },
        { id: "async_in", name: "async_in", direction: "input", width: 1, required: true, role: "data" },
        { id: "sync_out", name: "sync_out", direction: "output", width: 1, required: true, role: "data" },
      ],
    },
  },
  {
    key: "custom",
    label: "AI Custom",
    summary: "자연어 동작 명세",
    category: "AI",
    icon: Sparkles,
    data: {
      title: "Custom Block",
      instanceName: "u_custom",
      moduleName: "custom_block",
      libraryKey: "custom",
      kind: "custom",
      circuitType: "combinational",
      operation: "OUT = f(IN)",
      latency: 0,
      description: "이 블록이 수행할 동작을 자연어로 설명하세요.",
      accent: "#df80ff",
      ports: [
        { id: "in_data", name: "in_data", direction: "input", width: 16, required: true, role: "data" },
        { id: "out_data", name: "out_data", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
];

function createInitialTopInput(
  id: string,
  title: string,
  signalName: string,
  width: number,
  role: NonNullable<PortDefinition["role"]>,
  position: { x: number; y: number },
  description: string,
  operation = "TOP → " + signalName,
): DesignNode {
  return {
    id,
    type: "rtlBlock",
    position,
    data: {
      title,
      instanceName: id,
      moduleName: "top_input",
      libraryKey: "top-input",
      kind: "boundary-input",
      circuitType: "io",
      operation,
      latency: 0,
      description,
      accent: "#63e6be",
      ports: [
        {
          id: signalName,
          name: signalName,
          direction: "output",
          width,
          required: true,
          role,
        },
      ],
    },
  };
}

function createInitialTopOutput(
  id: string,
  title: string,
  signalName: string,
  width: number,
  role: NonNullable<PortDefinition["role"]>,
  position: { x: number; y: number },
  description: string,
): DesignNode {
  return {
    id,
    type: "rtlBlock",
    position,
    data: {
      title,
      instanceName: id,
      moduleName: "top_output",
      libraryKey: "top-output",
      kind: "boundary-output",
      circuitType: "io",
      operation: signalName + " → TOP",
      latency: 0,
      description,
      accent: "#ffd166",
      ports: [
        {
          id: signalName,
          name: signalName,
          direction: "input",
          width,
          required: true,
          role,
        },
      ],
    },
  };
}

type InitialBlockOverrides = Partial<BlockData> & {
  dataWidth?: number;
  dataRole?: NonNullable<PortDefinition["role"]>;
};

function createInitialLibraryNode(
  libraryKey: string,
  id: string,
  position: { x: number; y: number },
  overrides: InitialBlockOverrides,
): DesignNode {
  const item = libraryItems.find((entry) => entry.key === libraryKey);
  if (!item) throw new Error("Unknown initial library block: " + libraryKey);
  const {
    dataWidth,
    dataRole,
    ports: overridePorts,
    ...dataOverrides
  } = overrides;
  const ports = (overridePorts ?? item.data.ports).map((port) => ({
    ...port,
    role: dataRole !== undefined && port.role === "data" ? dataRole : port.role,
    width:
      dataWidth !== undefined && port.role === "data"
        ? dataWidth
        : port.width,
  }));
  return {
    id,
    type: "rtlBlock",
    position,
    data: {
      ...item.data,
      ...dataOverrides,
      ports,
    },
  };
}

function createInitialEdge(
  id: string,
  source: string,
  sourceHandle: string,
  target: string,
  targetHandle: string,
  role: NonNullable<PortDefinition["role"]>,
  width: number,
  label: string,
): DesignEdge {
  return {
    id,
    source,
    sourceHandle,
    target,
    targetHandle,
    ...edgePresentation(role, width, label),
  };
}

const initialNodes: DesignNode[] = [
  createInitialTopInput(
    "clk_source",
    "Clock",
    "clk",
    1,
    "clock",
    { x: 10, y: 10 },
    "스트리밍 파이프라인 기준 clock",
    "CLOCK SOURCE",
  ),
  createInitialTopInput(
    "reset_source",
    "Reset",
    "rst_n",
    1,
    "reset",
    { x: 10, y: 120 },
    "Active-low asynchronous reset",
    "ASYNC RESET_n",
  ),
  createInitialTopInput(
    "sample_source",
    "Sample Data",
    "sample_data",
    16,
    "data",
    { x: 10, y: 250 },
    "처리할 16-bit 입력 샘플",
  ),
  createInitialTopInput(
    "bias_source",
    "Bias Value",
    "bias_value",
    16,
    "data",
    { x: 10, y: 370 },
    "선택적으로 입력에 더할 16-bit bias",
  ),
  createInitialTopInput(
    "mode_source",
    "Add Bias",
    "add_bias",
    1,
    "control",
    { x: 10, y: 490 },
    "원본 데이터와 bias 적용 데이터 선택",
  ),
  createInitialTopInput(
    "valid_source",
    "Input Valid",
    "in_valid",
    1,
    "control",
    { x: 10, y: 610 },
    "입력 데이터 유효 신호",
  ),
  createInitialTopInput(
    "consume_source",
    "Consume",
    "consume",
    1,
    "control",
    { x: 10, y: 730 },
    "FIFO에서 다음 데이터를 읽는 요청",
  ),
  createInitialLibraryNode("adder", "adder0", { x: 300, y: 250 }, {
    title: "Bias Adder",
    instanceName: "u_bias_adder",
    moduleName: "bias_adder",
    operation: "Y = SAMPLE + BIAS",
    description: "입력 샘플에 설정된 bias를 조합 논리로 더합니다.",
  }),
  createInitialLibraryNode("mux2", "mux0", { x: 520, y: 260 }, {
    title: "Bypass Mux",
    instanceName: "u_bypass_mux",
    moduleName: "bypass_mux",
    operation: "Y = ADD_BIAS ? BIASED : RAW",
    description: "add_bias에 따라 원본 또는 bias 적용 데이터를 선택합니다.",
  }),
  createInitialLibraryNode("register", "data_pipe", { x: 740, y: 250 }, {
    title: "Data Pipeline Register",
    instanceName: "u_data_pipe",
    moduleName: "data_pipeline_register",
    operation: "DATA_Q ← DATA_D @ clk↑",
    description: "FIFO 입력 데이터 경로에 1-cycle pipeline을 추가합니다.",
  }),
  createInitialLibraryNode("register", "valid_pipe", { x: 520, y: 600 }, {
    title: "Valid Pipeline Register",
    instanceName: "u_valid_pipe",
    moduleName: "valid_pipeline_register",
    operation: "VALID_Q ← VALID_D @ clk↑",
    description: "데이터 파이프라인과 in_valid의 cycle을 정렬합니다.",
    dataWidth: 1,
    dataRole: "control",
  }),
  createInitialLibraryNode("sync-fifo", "fifo0", { x: 980, y: 150 }, {
    title: "Stream FIFO",
    instanceName: "u_stream_fifo",
    moduleName: "stream_fifo",
    operation: "BUFFER · 16 × 16-bit",
    description: "파이프라인 결과를 저장하고 consume 요청에 따라 출력합니다.",
  }),
  createInitialLibraryNode("counter", "counter0", { x: 980, y: 650 }, {
    title: "Write Request Counter",
    instanceName: "u_write_counter",
    moduleName: "write_request_counter",
    operation: "COUNT ← COUNT + 1 when VALID_Q",
    description: "파이프라인을 통과한 write 요청 cycle 수를 집계합니다.",
  }),
  createInitialTopOutput(
    "stream_sink",
    "Stream Data Out",
    "stream_data_out",
    16,
    "data",
    { x: 1270, y: 180 },
    "FIFO에서 읽은 16-bit 데이터",
  ),
  createInitialTopOutput(
    "full_sink",
    "FIFO Full",
    "fifo_full",
    1,
    "control",
    { x: 1270, y: 370 },
    "FIFO가 가득 찬 상태",
  ),
  createInitialTopOutput(
    "empty_sink",
    "FIFO Empty",
    "fifo_empty",
    1,
    "control",
    { x: 1270, y: 490 },
    "FIFO가 비어 있는 상태",
  ),
  createInitialTopOutput(
    "count_sink",
    "Write Request Count",
    "write_request_count",
    16,
    "data",
    { x: 1270, y: 680 },
    "처리된 write 요청 cycle 누계",
  ),
];

const initialEdges: DesignEdge[] = [
  createInitialEdge("e_clk_data_pipe", "clk_source", "clk", "data_pipe", "clk", "clock", 1, "clk"),
  createInitialEdge("e_rst_data_pipe", "reset_source", "rst_n", "data_pipe", "rst_n", "reset", 1, "rst_n"),
  createInitialEdge("e_clk_valid_pipe", "clk_source", "clk", "valid_pipe", "clk", "clock", 1, "clk"),
  createInitialEdge("e_rst_valid_pipe", "reset_source", "rst_n", "valid_pipe", "rst_n", "reset", 1, "rst_n"),
  createInitialEdge("e_clk_fifo", "clk_source", "clk", "fifo0", "clk", "clock", 1, "clk"),
  createInitialEdge("e_rst_fifo", "reset_source", "rst_n", "fifo0", "rst_n", "reset", 1, "rst_n"),
  createInitialEdge("e_clk_counter", "clk_source", "clk", "counter0", "clk", "clock", 1, "clk"),
  createInitialEdge("e_rst_counter", "reset_source", "rst_n", "counter0", "rst_n", "reset", 1, "rst_n"),
  createInitialEdge("e_sample_adder", "sample_source", "sample_data", "adder0", "a", "data", 16, "sample_data"),
  createInitialEdge("e_bias_adder", "bias_source", "bias_value", "adder0", "b", "data", 16, "bias_value"),
  createInitialEdge("e_sample_mux", "sample_source", "sample_data", "mux0", "d0", "data", 16, "raw_data"),
  createInitialEdge("e_adder_mux", "adder0", "y", "mux0", "d1", "data", 16, "biased_data"),
  createInitialEdge("e_mode_mux", "mode_source", "add_bias", "mux0", "sel", "control", 1, "add_bias"),
  createInitialEdge("e_mux_data_pipe", "mux0", "y", "data_pipe", "d", "data", 16, "selected_data"),
  createInitialEdge("e_data_pipe_fifo", "data_pipe", "q", "fifo0", "din", "data", 16, "pipelined_data"),
  createInitialEdge("e_valid_valid_pipe", "valid_source", "in_valid", "valid_pipe", "d", "control", 1, "in_valid"),
  createInitialEdge("e_valid_pipe_fifo", "valid_pipe", "q", "fifo0", "wr_en", "control", 1, "valid_q"),
  createInitialEdge("e_valid_pipe_counter", "valid_pipe", "q", "counter0", "enable", "control", 1, "valid_q"),
  createInitialEdge("e_consume_fifo", "consume_source", "consume", "fifo0", "rd_en", "control", 1, "consume"),
  createInitialEdge("e_fifo_stream_out", "fifo0", "dout", "stream_sink", "stream_data_out", "data", 16, "stream_data_out"),
  createInitialEdge("e_fifo_full", "fifo0", "full", "full_sink", "fifo_full", "control", 1, "fifo_full"),
  createInitialEdge("e_fifo_empty", "fifo0", "empty", "empty_sink", "fifo_empty", "control", 1, "fifo_empty"),
  createInitialEdge("e_counter_out", "counter0", "count", "count_sink", "write_request_count", "data", 16, "write_request_count"),
];

function cloneNodes(nodes: DesignNode[]): DesignNode[] {
  return nodes.map((node) => ({
    ...node,
    position: { ...node.position },
    data: {
      ...node.data,
      ports: node.data.ports.map((port) => ({ ...port })),
    },
  }));
}

function cloneEdges(edges: DesignEdge[]): DesignEdge[] {
  return edges.map((edge) => ({
    ...edge,
    style: { ...(edge.style ?? edgeStyle) },
    markerEnd:
      edge.markerEnd ?? { type: MarkerType.ArrowClosed, color: "#8da6ff" },
  }));
}

interface ModuleLogicView {
  nodes: DesignNode[];
  edges: DesignEdge[];
}

function buildModuleLogicView(parent: DesignNode): ModuleLogicView {
  const inputs = parent.data.ports.filter((port) => port.direction === "input");
  const outputs = parent.data.ports.filter(
    (port) => port.direction === "output",
  );
  const viewNodes: DesignNode[] = [];
  const viewEdges: DesignEdge[] = [];
  const prefix = "detail_" + parent.id + "_";

  inputs.forEach((port, index) => {
    viewNodes.push({
      id: prefix + "input_" + port.id,
      type: "rtlBlock",
      position: { x: 0, y: 70 + index * 86 },
      data: {
        title: port.name,
        instanceName: "module_input",
        moduleName: parent.data.moduleName,
        libraryKey: "hierarchy-port",
        kind: "boundary-input",
        circuitType: "io",
        operation: "PORT → " + port.name,
        latency: 0,
        description: parent.data.moduleName + "의 입력 포트",
        accent:
          port.role === "clock"
            ? "#f8c15c"
            : port.role === "reset"
              ? "#ff7d95"
              : "#63e6be",
        ports: [
          {
            ...port,
            id: "signal",
            direction: "output",
          },
        ],
      },
    });
  });

  outputs.forEach((port, index) => {
    viewNodes.push({
      id: prefix + "output_" + port.id,
      type: "rtlBlock",
      position: { x: 790, y: 120 + index * 96 },
      data: {
        title: port.name,
        instanceName: "module_output",
        moduleName: parent.data.moduleName,
        libraryKey: "hierarchy-port",
        kind: "boundary-output",
        circuitType: "io",
        operation: port.name + " → PORT",
        latency: 0,
        description: parent.data.moduleName + "의 출력 포트",
        accent: "#ffd166",
        ports: [
          {
            ...port,
            id: "signal",
            direction: "input",
          },
        ],
      },
    });
  });

  const connect = (
    id: string,
    source: string,
    sourceHandle: string,
    target: string,
    targetHandle: string,
    port: PortDefinition,
  ) => {
    viewEdges.push({
      id: prefix + id,
      source,
      sourceHandle,
      target,
      targetHandle,
      ...edgePresentation(port.role, port.width, port.name),
    });
  };

  const isStateLogic =
    parent.data.circuitType === "sequential" &&
    parent.data.libraryKey !== "register";

  if (isStateLogic) {
    const clockResetInputs = inputs.filter(
      (port) => port.role === "clock" || port.role === "reset",
    );
    const functionalInputs = inputs.filter(
      (port) => port.role !== "clock" && port.role !== "reset",
    );
    const stateWidth = outputs[0]?.width ?? functionalInputs[0]?.width ?? 1;
    const nextLogicId = prefix + "next_logic";
    const stateRegisterId = prefix + "state_register";
    const nextOperation =
      parent.data.libraryKey === "counter"
        ? "NEXT = EN ? Q + 1 : Q"
        : parent.data.libraryKey === "accumulator"
          ? "NEXT = Q + DATA"
          : parent.data.libraryKey === "sync-fifo"
            ? "PTR / COUNT ← PUSH / POP"
            : parent.data.libraryKey === "single-port-ram"
              ? "MEM[ADDR] ← DIN when WE"
              : parent.data.libraryKey === "cdc-sync"
                ? "FF2 ← FF1 ← ASYNC"
          : "NEXT = f(INPUTS, Q)";

    viewNodes.push(
      {
        id: nextLogicId,
        type: "rtlBlock",
        position: { x: 285, y: 105 },
        data: {
          title: "Next-state logic",
          instanceName: "comb_next",
          moduleName: parent.data.moduleName + "_next",
          libraryKey: "primitive:next-state",
          kind: "logic",
          circuitType: "combinational",
          operation: nextOperation,
          latency: 0,
          description: "현재 상태와 입력으로 다음 상태를 계산합니다.",
          accent: "#f6bd64",
          ports: [
            ...functionalInputs.map((port) => ({ ...port })),
            {
              id: "state_feedback",
              name: "state_q",
              direction: "input",
              width: stateWidth,
              role: "data",
            },
            {
              id: "next_state",
              name: "next_state",
              direction: "output",
              width: stateWidth,
              role: "data",
            },
          ],
        },
      },
      {
        id: stateRegisterId,
        type: "rtlBlock",
        position: { x: 525, y: 175 },
        data: {
          title: "State register",
          instanceName: "state_q",
          moduleName: parent.data.moduleName + "_state",
          libraryKey: "primitive:state-register",
          kind: "storage",
          circuitType: "sequential",
          operation: "Q ← D @ clk↑",
          latency: Math.max(1, parent.data.latency),
          description: "clock edge에서 다음 상태를 저장합니다.",
          accent: "#8b95ff",
          ports: [
            ...clockResetInputs.map((port) => ({ ...port })),
            {
              id: "d_internal",
              name: "d",
              direction: "input",
              width: stateWidth,
              role: "data",
            },
            {
              id: "q_internal",
              name: "q",
              direction: "output",
              width: stateWidth,
              role: "data",
            },
          ],
        },
      },
    );

    functionalInputs.forEach((port) =>
      connect(
        "input_to_logic_" + port.id,
        prefix + "input_" + port.id,
        "signal",
        nextLogicId,
        port.id,
        port,
      ),
    );
    clockResetInputs.forEach((port) =>
      connect(
        "control_to_register_" + port.id,
        prefix + "input_" + port.id,
        "signal",
        stateRegisterId,
        port.id,
        port,
      ),
    );
    connect(
      "next_to_d",
      nextLogicId,
      "next_state",
      stateRegisterId,
      "d_internal",
      { id: "next", name: "next_state", direction: "output", width: stateWidth, role: "data" },
    );
    connect(
      "q_feedback",
      stateRegisterId,
      "q_internal",
      nextLogicId,
      "state_feedback",
      { id: "feedback", name: "state_q", direction: "output", width: stateWidth, role: "data" },
    );
    outputs.forEach((port) =>
      connect(
        "register_to_output_" + port.id,
        stateRegisterId,
        "q_internal",
        prefix + "output_" + port.id,
        "signal",
        port,
      ),
    );
  } else {
    const coreId = prefix + "logic_core";
    const coreTitle =
      parent.data.libraryKey === "register"
        ? "D flip-flop"
        : parent.data.libraryKey === "adder"
          ? "Adder cell"
          : parent.data.libraryKey.startsWith("mux")
            ? "Mux select matrix"
            : "RTL logic core";
    viewNodes.push({
      id: coreId,
      type: "rtlBlock",
      position: { x: 360, y: 135 },
      data: {
        ...parent.data,
        title: coreTitle,
        instanceName: "logic_primitive",
        libraryKey: "primitive:" + parent.data.libraryKey,
        ports: parent.data.ports.map((port) => ({ ...port })),
      },
    });
    inputs.forEach((port) =>
      connect(
        "input_to_core_" + port.id,
        prefix + "input_" + port.id,
        "signal",
        coreId,
        port.id,
        port,
      ),
    );
    outputs.forEach((port) =>
      connect(
        "core_to_output_" + port.id,
        coreId,
        port.id,
        prefix + "output_" + port.id,
        "signal",
        port,
      ),
    );
  }

  return { nodes: viewNodes, edges: viewEdges };
}

function nodeSymbolFamily(data: BlockData) {
  const key = data.libraryKey.replace("primitive:", "");
  if (key.startsWith("mux")) return "mux";
  if (key === "adder" || (key === "next-state" && data.operation.includes("+"))) {
    return "adder";
  }
  if (key === "register" || key === "state-register") return "register";
  if (key === "accumulator") return "accumulator";
  if (key === "counter") return "counter";
  if (data.kind === "boundary-input") return "io-input";
  if (data.kind === "boundary-output") return "io-output";
  if (data.kind === "custom" || key === "next-state") return "logic";
  return "block";
}

function RtlBlockNode({ data, selected }: NodeProps<DesignNode>) {
  const symbolFamily = nodeSymbolFamily(data);
  const isBoundary =
    data.kind === "boundary-input" || data.kind === "boundary-output";
  const canDrill =
    !isBoundary && !data.libraryKey.startsWith("primitive:");
  const circuitLabel =
    data.circuitType === "sequential"
      ? "SEQ"
      : data.circuitType === "combinational"
        ? "COMB"
        : "I/O";
  const circuitDescription =
    data.circuitType === "sequential"
      ? data.latency + " cycle"
      : data.circuitType === "combinational"
        ? "0 cycle"
        : "top boundary";

  return (
    <div
      className={
        "rtl-node rtl-node-" +
        data.circuitType +
        " rtl-symbol-" +
        symbolFamily +
        " " +
        (selected ? "rtl-node-selected" : "") +
        (isBoundary ? " rtl-node-boundary" : "")
      }
      style={{ "--node-accent": data.accent } as React.CSSProperties}
      title={data.description}
    >
      <div className="node-accent" />
      <div className="node-heading">
        <div className="node-icon">
          {data.kind === "boundary-input" ? (
            <LogIn size={15} />
          ) : data.kind === "boundary-output" ? (
            <PanelLeft size={15} />
          ) : data.kind === "storage" ? (
            <MemoryStick size={15} />
          ) : data.kind === "ip" ? (
            <Box size={15} />
          ) : data.kind === "custom" ? (
            <Sparkles size={15} />
          ) : (
            <SquareFunction size={15} />
          )}
        </div>
        <div className="node-identity">
          <strong>{data.title}</strong>
          <span>
            {isBoundary
              ? data.libraryKey === "hierarchy-port"
                ? "MODULE PORT"
                : "TOP PORT"
              : data.instanceName}
          </span>
        </div>
        <span className={"circuit-chip circuit-chip-" + data.circuitType}>
          {data.circuitType === "sequential" && <Clock3 size={10} />}
          {data.circuitType === "combinational" && <Zap size={10} />}
          {circuitLabel}
        </span>
      </div>
      <div className="node-function">
        <code>{data.operation}</code>
        <span>{circuitDescription}</span>
      </div>
      {canDrill && (
        <div className="node-drill-hint">
          <Braces size={10} /> DOUBLE CLICK · OPEN LOGIC
        </div>
      )}
      <div className="node-ports">
        {data.ports.map((port) => (
          <div
            className={
              "node-port-row node-port-" +
              port.direction +
              " node-port-role-" +
              (port.role ?? "data")
            }
            key={port.id}
          >
            {port.direction === "input" && (
              <Handle
                id={port.id}
                type="target"
                position={Position.Left}
                className="rtl-handle"
              />
            )}
            {port.role === "clock" && (
              <span className="port-role-symbol port-clock-symbol">▷</span>
            )}
            {port.role === "reset" && (
              <span className="port-role-symbol port-reset-symbol">○</span>
            )}
            <span className="port-name">{port.name}</span>
            <span className="port-width">{port.width === 1 ? "1b" : port.width + "b"}</span>
            {port.direction === "output" && (
              <Handle
                id={port.id}
                type="source"
                position={Position.Right}
                className="rtl-handle"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const nodeTypes = { rtlBlock: RtlBlockNode };

function toSvIdentifier(value: string, fallback: string) {
  const normalized = value
    .trim()
    .replace(/[^a-zA-Z0-9_$]/g, "_")
    .replace(/^[^a-zA-Z_$]+/, "");
  return normalized || fallback;
}

function svRange(width: number) {
  return width > 1 ? "[" + (width - 1) + ":0] " : "";
}

function findPort(
  nodes: DesignNode[],
  nodeId: string | null,
  portId: string | null,
) {
  const node = nodes.find((item) => item.id === nodeId);
  const port = node?.data.ports.find((item) => item.id === portId);
  return node && port ? { node, port } : null;
}

function validateDesign(nodes: DesignNode[], edges: DesignEdge[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const instanceNames = new Map<string, string>();
  const topPortNames = new Map<string, string>();

  nodes.forEach((node) => {
    if (
      node.data.kind !== "boundary-input" &&
      node.data.kind !== "boundary-output"
    ) {
      const instanceName = toSvIdentifier(node.data.instanceName, "u_block");
      const previous = instanceNames.get(instanceName);
      if (previous) {
        diagnostics.push({
          id: "duplicate-instance-" + node.id,
          severity: "error",
          title: "중복된 instance 이름",
          detail: previous + "와 " + node.data.title + "이 '" + instanceName + "' 이름을 함께 사용합니다.",
        });
      } else {
        instanceNames.set(instanceName, node.data.title);
      }
    }

    if (
      node.data.kind === "boundary-input" ||
      node.data.kind === "boundary-output"
    ) {
      node.data.ports.forEach((port) => {
        const name = toSvIdentifier(port.name, "signal");
        const previous = topPortNames.get(name);
        if (previous) {
          diagnostics.push({
            id: "duplicate-top-" + node.id + "-" + port.id,
            severity: "error",
            title: "중복된 Top 포트",
            detail: previous + "와 " + node.data.title + "이 '" + name + "' 포트를 함께 사용합니다.",
          });
        } else {
          topPortNames.set(name, node.data.title);
        }
      });
    }

    if (
      node.data.circuitType === "sequential" &&
      !node.data.ports.some(
        (port) => port.direction === "input" && port.role === "clock",
      )
    ) {
      diagnostics.push({
        id: "missing-clock-" + node.id,
        severity: "error",
        title: "순차회로 clock 누락",
        detail:
          node.data.title +
          "은 SEQ 블록이므로 role이 clock인 입력 포트가 필요합니다.",
      });
    }

    if (
      node.data.circuitType === "combinational" &&
      node.data.latency > 0
    ) {
      diagnostics.push({
        id: "comb-latency-" + node.id,
        severity: "warning",
        title: "조합회로 latency 확인",
        detail:
          node.data.title +
          "은 COMB 블록이지만 latency가 " +
          node.data.latency +
          " cycle로 설정되어 있습니다.",
      });
    }

    node.data.ports.forEach((port) => {
      const matches =
        port.direction === "input"
          ? edges.filter(
              (edge) =>
                edge.target === node.id && edge.targetHandle === port.id,
            )
          : edges.filter(
              (edge) =>
                edge.source === node.id && edge.sourceHandle === port.id,
            );

      if (port.direction === "input" && matches.length > 1) {
        diagnostics.push({
          id: "multi-driver-" + node.id + "-" + port.id,
          severity: "error",
          title: "다중 driver",
          detail: node.data.title + "." + port.name + "에 둘 이상의 신호가 연결됐습니다.",
        });
      }

      if (port.required && matches.length === 0) {
        diagnostics.push({
          id: "unconnected-" + node.id + "-" + port.id,
          severity: port.direction === "input" ? "error" : "warning",
          title: "연결되지 않은 필수 포트",
          detail: node.data.title + "." + port.name + " 연결을 확인하세요.",
        });
      }
    });
  });

  edges.forEach((edge) => {
    const source = findPort(nodes, edge.source, edge.sourceHandle ?? null);
    const target = findPort(nodes, edge.target, edge.targetHandle ?? null);
    if (!source || !target) {
      diagnostics.push({
        id: "missing-port-" + edge.id,
        severity: "error",
        title: "유효하지 않은 연결",
        detail: "삭제되었거나 존재하지 않는 포트에 연결되어 있습니다.",
      });
      return;
    }
    if (source.port.direction !== "output" || target.port.direction !== "input") {
      diagnostics.push({
        id: "direction-" + edge.id,
        severity: "error",
        title: "포트 방향 오류",
        detail: "연결은 output에서 input 방향이어야 합니다.",
      });
    }
    if (source.port.width !== target.port.width) {
      diagnostics.push({
        id: "width-" + edge.id,
        severity: "error",
        title: "비트 폭 불일치",
        detail:
          source.node.data.title +
          "." +
          source.port.name +
          " (" +
          source.port.width +
          "b) → " +
          target.node.data.title +
          "." +
          target.port.name +
          " (" +
          target.port.width +
          "b)",
      });
    }
  });

  const moduleSignatures = new Map<string, string>();
  nodes
    .filter(
      (node) =>
        node.data.kind !== "boundary-input" &&
        node.data.kind !== "boundary-output",
    )
    .forEach((node) => {
      const moduleName = toSvIdentifier(node.data.moduleName, "generated_block");
      const signature = JSON.stringify(
        node.data.ports.map((port) => [
          port.name,
          port.direction,
          port.width,
        ]),
      );
      const previous = moduleSignatures.get(moduleName);
      if (previous && previous !== signature) {
        diagnostics.push({
          id: "signature-" + node.id,
          severity: "error",
          title: "Module interface 충돌",
          detail:
            "'" +
            moduleName +
            "'을 사용하는 블록들의 포트 구성이 서로 다릅니다. module 이름을 분리하세요.",
        });
      } else {
        moduleSignatures.set(moduleName, signature);
      }
    });

  if (diagnostics.length === 0) {
    diagnostics.push({
      id: "clean",
      severity: "info",
      title: "설계 그래프 검증 완료",
      detail: nodes.length + "개 블록과 " + edges.length + "개 net의 구조 검사를 통과했습니다.",
    });
  }
  return diagnostics;
}

function emitModule(node: DesignNode) {
  const moduleName = toSvIdentifier(node.data.moduleName, "generated_block");
  const ports = node.data.ports;
  const portList = ports
    .map(
      (port, index) =>
        "  " +
        port.direction +
        " logic " +
        svRange(port.width) +
        toSvIdentifier(port.name, "signal") +
        (index === ports.length - 1 ? "" : ","),
    )
    .join("\n");
  const inputs = ports.filter(
    (port) =>
      port.direction === "input" &&
      port.role !== "clock" &&
      port.role !== "reset",
  );
  const outputs = ports.filter((port) => port.direction === "output");
  const clock = ports.find((port) => port.role === "clock");
  const reset = ports.find((port) => port.role === "reset");
  const lines = [
    "// Generated by Diagram to RTL",
    "// Circuit: " +
      node.data.circuitType.toUpperCase() +
      " | latency=" +
      node.data.latency +
      " cycle(s)",
    "// Operation: " + node.data.operation.replace(/\r?\n/g, " "),
    "// Contract: " + node.data.description.replace(/\r?\n/g, " "),
    "module " + moduleName + " (",
    portList,
    ");",
    "",
  ];

  const inputName = toSvIdentifier(inputs[0]?.name ?? "data_in", "data_in");
  const outputName = toSvIdentifier(outputs[0]?.name ?? "data_out", "data_out");
  const clockName = toSvIdentifier(clock?.name ?? "clk", "clk");
  const resetName = toSvIdentifier(reset?.name ?? "rst_n", "rst_n");
  const resetActiveLow = resetName.toLowerCase().endsWith("_n");
  const portNameById = (id: string, fallback: string) =>
    toSvIdentifier(
      ports.find((port) => port.id === id)?.name ?? fallback,
      fallback,
    );

  if (
    node.data.libraryKey === "accumulator" ||
    (node.data.libraryKey === "custom" &&
      /누적|accumul/i.test(node.data.description))
  ) {
    lines.push(
      "  always_ff @(posedge " +
        clockName +
        (reset ? " or " + (resetActiveLow ? "negedge " : "posedge ") + resetName : "") +
        ") begin",
    );
    if (reset) {
      lines.push(
        "    if (" + (resetActiveLow ? "!" : "") + resetName + ")",
        "      " + outputName + " <= '0;",
        "    else",
        "      " + outputName + " <= " + outputName + " + " + inputName + ";",
      );
    } else {
      lines.push("    " + outputName + " <= " + outputName + " + " + inputName + ";");
    }
    lines.push("  end");
  } else if (node.data.libraryKey === "register") {
    lines.push(
      "  always_ff @(posedge " +
        clockName +
        (reset ? " or " + (resetActiveLow ? "negedge " : "posedge ") + resetName : "") +
        ") begin",
    );
    if (reset) {
      lines.push(
        "    if (" + (resetActiveLow ? "!" : "") + resetName + ")",
        "      " + outputName + " <= '0;",
        "    else",
        "      " + outputName + " <= " + inputName + ";",
      );
    } else {
      lines.push("    " + outputName + " <= " + inputName + ";");
    }
    lines.push("  end");
  } else if (node.data.libraryKey === "counter") {
    const enable = inputs.find((port) => port.role === "control") ?? inputs[0];
    const enableName = toSvIdentifier(enable?.name ?? "enable", "enable");
    lines.push(
      "  always_ff @(posedge " +
        clockName +
        (reset ? " or " + (resetActiveLow ? "negedge " : "posedge ") + resetName : "") +
        ") begin",
      "    if (" + (resetActiveLow ? "!" : "") + resetName + ")",
      "      " + outputName + " <= '0;",
      "    else if (" + enableName + ")",
      "      " + outputName + " <= " + outputName + " + 1'b1;",
      "  end",
    );
  } else if (node.data.libraryKey === "sync-fifo") {
    const fifoClock = portNameById("clk", "clk");
    const fifoReset = portNameById("rst_n", "rst_n");
    const writeEnable = portNameById("wr_en", "wr_en");
    const readEnable = portNameById("rd_en", "rd_en");
    const dataInput = portNameById("din", "din");
    const dataOutput = portNameById("dout", "dout");
    const fullOutput = portNameById("full", "full");
    const emptyOutput = portNameById("empty", "empty");
    const dataWidth = Math.max(
      1,
      ports.find((port) => port.id === "din")?.width ?? 16,
    );
    lines.push(
      "  localparam int DATA_W = " + dataWidth + ";",
      "  localparam int DEPTH = 16;",
      "  localparam int PTR_W = $clog2(DEPTH);",
      "",
      "  logic [DATA_W-1:0] mem [0:DEPTH-1];",
      "  logic [PTR_W-1:0] wr_ptr, rd_ptr;",
      "  logic [PTR_W:0] count;",
      "  logic do_write, do_read;",
      "",
      "  assign " + fullOutput + " = (count == DEPTH);",
      "  assign " + emptyOutput + " = (count == 0);",
      "  assign do_write = " + writeEnable + " && !" + fullOutput + ";",
      "  assign do_read = " + readEnable + " && !" + emptyOutput + ";",
      "",
      "  always_ff @(posedge " + fifoClock + " or negedge " + fifoReset + ") begin",
      "    if (!" + fifoReset + ") begin",
      "      wr_ptr <= '0;",
      "      rd_ptr <= '0;",
      "      count <= '0;",
      "      " + dataOutput + " <= '0;",
      "    end else begin",
      "      if (do_write) begin",
      "        mem[wr_ptr] <= " + dataInput + ";",
      "        wr_ptr <= wr_ptr + 1'b1;",
      "      end",
      "      if (do_read) begin",
      "        " + dataOutput + " <= mem[rd_ptr];",
      "        rd_ptr <= rd_ptr + 1'b1;",
      "      end",
      "      unique case ({do_write, do_read})",
      "        2'b10: count <= count + 1'b1;",
      "        2'b01: count <= count - 1'b1;",
      "        default: count <= count;",
      "      endcase",
      "    end",
      "  end",
    );
  } else if (node.data.libraryKey === "single-port-ram") {
    const ramClock = portNameById("clk", "clk");
    const writeEnable = portNameById("we", "we");
    const address = portNameById("addr", "addr");
    const dataInput = portNameById("din", "din");
    const dataOutput = portNameById("dout", "dout");
    const addressWidth = Math.max(
      1,
      ports.find((port) => port.id === "addr")?.width ?? 8,
    );
    const dataWidth = Math.max(
      1,
      ports.find((port) => port.id === "din")?.width ?? 16,
    );
    lines.push(
      "  localparam int ADDR_W = " + addressWidth + ";",
      "  localparam int DATA_W = " + dataWidth + ";",
      "  localparam int DEPTH = 1 << ADDR_W;",
      "",
      "  logic [DATA_W-1:0] mem [0:DEPTH-1];",
      "",
      "  always_ff @(posedge " + ramClock + ") begin",
      "    if (" + writeEnable + ")",
      "      mem[" + address + "] <= " + dataInput + ";",
      "    " + dataOutput + " <= mem[" + address + "];",
      "  end",
    );
  } else if (node.data.libraryKey === "cdc-sync") {
    const cdcClock = portNameById("clk", "clk");
    const cdcReset = portNameById("rst_n", "rst_n");
    const asyncInput = portNameById("async_in", "async_in");
    const syncOutput = portNameById("sync_out", "sync_out");
    lines.push(
      "  (* ASYNC_REG = \"TRUE\" *) logic sync_meta;",
      "",
      "  always_ff @(posedge " + cdcClock + " or negedge " + cdcReset + ") begin",
      "    if (!" + cdcReset + ") begin",
      "      sync_meta <= 1'b0;",
      "      " + syncOutput + " <= 1'b0;",
      "    end else begin",
      "      sync_meta <= " + asyncInput + ";",
      "      " + syncOutput + " <= sync_meta;",
      "    end",
      "  end",
    );
  } else if (node.data.libraryKey === "adder") {
    const a = toSvIdentifier(inputs[0]?.name ?? "a", "a");
    const b = toSvIdentifier(inputs[1]?.name ?? "b", "b");
    lines.push("  assign " + outputName + " = " + a + " + " + b + ";");
  } else if (node.data.libraryKey.startsWith("mux")) {
    const dataInputs = inputs.filter((port) => port.role !== "control");
    const select = inputs.find((port) => port.role === "control");
    const selectName = toSvIdentifier(select?.name ?? "sel", "sel");
    const selectWidth = Math.max(
      1,
      select?.width ?? Math.ceil(Math.log2(Math.max(2, dataInputs.length))),
    );
    lines.push("  always_comb begin", "    unique case (" + selectName + ")");
    dataInputs.forEach((port, index) => {
      lines.push(
        "      " +
          selectWidth +
          "'d" +
          index +
          ": " +
          outputName +
          " = " +
          toSvIdentifier(port.name, "d" + index) +
          ";",
      );
    });
    lines.push(
      "      default: " + outputName + " = '0;",
      "    endcase",
      "  end",
    );
  } else if (node.data.circuitType === "sequential" && clock) {
    lines.push(
      "  always_ff @(posedge " +
        clockName +
        (reset
          ? " or " +
            (resetActiveLow ? "negedge " : "posedge ") +
            resetName
          : "") +
        ") begin",
    );
    if (reset) {
      lines.push(
        "    if (" + (resetActiveLow ? "!" : "") + resetName + ")",
        "      " + outputName + " <= '0;",
        "    else",
        "      " + outputName + " <= " + inputName + ";",
      );
    } else {
      lines.push("    " + outputName + " <= " + inputName + ";");
    }
    lines.push("  end");
    lines.push(
      "",
      "  // TODO: replace the default registered transfer with LLM-synthesized behavior.",
    );
  } else {
    outputs.forEach((output, index) => {
      const source = inputs[Math.min(index, Math.max(inputs.length - 1, 0))];
      lines.push(
        "  assign " +
          toSvIdentifier(output.name, "out_data") +
          " = " +
          (source ? toSvIdentifier(source.name, "in_data") : "'0") +
          ";",
      );
    });
    lines.push("", "  // TODO: connect an LLM provider for free-form behavior synthesis.");
  }

  lines.push("", "endmodule", "");
  return lines.join("\n");
}

function emitTop(nodes: DesignNode[], edges: DesignEdge[]) {
  const topInputs = nodes
    .filter((node) => node.data.kind === "boundary-input")
    .flatMap((node) =>
      node.data.ports.map((port) => ({ node, port, direction: "input" })),
    );
  const topOutputs = nodes
    .filter((node) => node.data.kind === "boundary-output")
    .flatMap((node) =>
      node.data.ports.map((port) => ({ node, port, direction: "output" })),
    );
  const blocks = nodes.filter(
    (node) =>
      node.data.kind !== "boundary-input" &&
      node.data.kind !== "boundary-output",
  );

  const topPorts = [...topInputs, ...topOutputs];
  const declarations = topPorts
    .map(
      (entry, index) =>
        "  " +
        entry.direction +
        " logic " +
        svRange(entry.port.width) +
        toSvIdentifier(entry.port.name, "signal") +
        (index === topPorts.length - 1 ? "" : ","),
    )
    .join("\n");

  function sourceSignal(nodeId: string, portId: string | null) {
    const match = findPort(nodes, nodeId, portId);
    if (!match) return "'0";
    if (match.node.data.kind === "boundary-input") {
      return toSvIdentifier(match.port.name, "input_signal");
    }
    return (
      "net_" +
      toSvIdentifier(match.node.data.instanceName, match.node.id) +
      "_" +
      toSvIdentifier(match.port.name, "out")
    );
  }

  const signalLines = blocks.flatMap((node) =>
    node.data.ports
      .filter((port) => port.direction === "output")
      .map(
        (port) =>
          "  logic " +
          svRange(port.width) +
          sourceSignal(node.id, port.id) +
          ";",
      ),
  );

  const outputAssignments = topOutputs.map((entry) => {
    const edge = edges.find(
      (item) =>
        item.target === entry.node.id &&
        item.targetHandle === entry.port.id,
    );
    return (
      "  assign " +
      toSvIdentifier(entry.port.name, "output_signal") +
      " = " +
      (edge ? sourceSignal(edge.source, edge.sourceHandle ?? null) : "'0") +
      ";"
    );
  });

  const instanceLines = blocks.map((node) => {
    const portMaps = node.data.ports.map((port, index) => {
      let signal = "'0";
      if (port.direction === "input") {
        const edge = edges.find(
          (item) =>
            item.target === node.id && item.targetHandle === port.id,
        );
        if (edge) signal = sourceSignal(edge.source, edge.sourceHandle ?? null);
      } else {
        signal = sourceSignal(node.id, port.id);
      }
      return (
        "    ." +
        toSvIdentifier(port.name, "signal") +
        "(" +
        signal +
        ")" +
        (index === node.data.ports.length - 1 ? "" : ",")
      );
    });

    return [
      "  " +
        toSvIdentifier(node.data.moduleName, "generated_block") +
        " " +
        toSvIdentifier(node.data.instanceName, "u_block") +
        " (",
      portMaps.join("\n"),
      "  );",
    ].join("\n");
  });

  return [
    "// Generated by Diagram to RTL",
    "// Structural top generated deterministically from the design graph.",
    "module system_top (",
    declarations,
    ");",
    "",
    ...signalLines,
    signalLines.length ? "" : "",
    ...outputAssignments,
    outputAssignments.length ? "" : "",
    ...instanceLines.flatMap((entry) => [entry, ""]),
    "endmodule",
    "",
  ].join("\n");
}

function emitArtifacts(nodes: DesignNode[], edges: DesignEdge[]): Artifact[] {
  const artifacts: Artifact[] = [{ name: "top.sv", code: emitTop(nodes, edges) }];
  const emitted = new Set<string>();
  nodes
    .filter(
      (node) =>
        node.data.kind !== "boundary-input" &&
        node.data.kind !== "boundary-output",
    )
    .forEach((node) => {
      const moduleName = toSvIdentifier(node.data.moduleName, "generated_block");
      if (!emitted.has(moduleName)) {
        emitted.add(moduleName);
        artifacts.push({ name: moduleName + ".sv", code: emitModule(node) });
      }
    });
  return artifacts;
}

function buildIr(nodes: DesignNode[], edges: DesignEdge[]) {
  return {
    schemaVersion: "1.0",
    top: { name: "system_top" },
    blocks: nodes.map((node) => ({
      id: node.id,
      position: node.position,
      instanceName: node.data.instanceName,
      moduleName: node.data.moduleName,
      kind: node.data.kind,
      libraryKey: node.data.libraryKey,
      circuitType: node.data.circuitType,
      operation: node.data.operation,
      latency: node.data.latency,
      description: node.data.description,
      ports: node.data.ports,
    })),
    connections: edges.map((edge) => ({
      id: edge.id,
      from: { blockId: edge.source, portId: edge.sourceHandle },
      to: { blockId: edge.target, portId: edge.targetHandle },
    })),
  };
}

function downloadText(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  downloadBlob(filename, blob);
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

const OUTPUT_CONSOLE_MIN_HEIGHT = 160;
const OUTPUT_CONSOLE_DEFAULT_HEIGHT = 280;
const CANVAS_MIN_HEIGHT = 200;
const CANVAS_TOOLBAR_HEIGHT = 42;
const OUTPUT_RESIZER_HEIGHT = 9;

function StudioInner() {
  const { screenToFlowPosition } = useReactFlow<DesignNode, DesignEdge>();
  const [nodes, setNodes, onNodesChange] = useNodesState<DesignNode>(
    cloneNodes(initialNodes),
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<DesignEdge>(
    cloneEdges(initialEdges),
  );
  const updateNodeInternals = useUpdateNodeInternals();
  const [selectedNodeId, setSelectedNodeId] = useState("fifo0");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [newPortName, setNewPortName] = useState("new_port");
  const [newPortDirection, setNewPortDirection] =
    useState<PortDirection>("input");
  const [newPortRole, setNewPortRole] =
    useState<NonNullable<PortDefinition["role"]>>("data");
  const [newPortWidth, setNewPortWidth] = useState(16);
  const [bottomTab, setBottomTab] = useState<"rtl" | "diagnostics">("rtl");
  const [outputConsoleHeight, setOutputConsoleHeight] = useState(
    OUTPUT_CONSOLE_DEFAULT_HEIGHT,
  );
  const [outputConsoleMaxHeight, setOutputConsoleMaxHeight] = useState(520);
  const [isOutputResizing, setIsOutputResizing] = useState(false);
  const [buildState, setBuildState] = useState<BuildState>("ready");
  const [artifacts, setArtifacts] = useState<Artifact[]>(() =>
    emitArtifacts(initialNodes, initialEdges),
  );
  const [selectedArtifact, setSelectedArtifact] = useState("top.sv");
  const [copied, setCopied] = useState(false);
  const [draggedLibraryKey, setDraggedLibraryKey] = useState<string | null>(
    null,
  );
  const [openedModuleId, setOpenedModuleId] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const historyRef = useRef<GraphSnapshot[]>([]);
  const redoRef = useRef<GraphSnapshot[]>([]);
  const historyTransactionRef = useRef(false);
  const nodeDragHistoryRef = useRef(false);
  const centerWorkspaceRef = useRef<HTMLElement | null>(null);
  const outputResizeRef = useRef<{
    startY: number;
    startHeight: number;
  } | null>(null);
  const [historyDepth, setHistoryDepth] = useState(0);
  const [redoDepth, setRedoDepth] = useState(0);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );
  const internalModuleCount = useMemo(
    () =>
      nodes.filter(
        (node) =>
          node.data.kind !== "boundary-input" &&
          node.data.kind !== "boundary-output",
      ).length,
    [nodes],
  );
  const selectedNodeCount = useMemo(
    () => nodes.filter((node) => node.selected).length,
    [nodes],
  );
  const openedModule = useMemo(
    () => nodes.find((node) => node.id === openedModuleId) ?? null,
    [nodes, openedModuleId],
  );
  const moduleLogicView = useMemo(
    () => (openedModule ? buildModuleLogicView(openedModule) : null),
    [openedModule],
  );
  const canvasNodes = moduleLogicView?.nodes ?? nodes;
  const canvasEdges = moduleLogicView?.edges ?? edges;
  const selectedEdge = useMemo(
    () => edges.find((edge) => edge.id === selectedEdgeId) ?? null,
    [edges, selectedEdgeId],
  );
  const diagnostics = useMemo(
    () => validateDesign(nodes, edges),
    [nodes, edges],
  );
  const errorCount = diagnostics.filter(
    (diagnostic) => diagnostic.severity === "error",
  ).length;
  const warningCount = diagnostics.filter(
    (diagnostic) => diagnostic.severity === "warning",
  ).length;
  const activeArtifact =
    artifacts.find((artifact) => artifact.name === selectedArtifact) ??
    artifacts[0];
  const currentGraphRef = useRef<GraphSnapshot>({
    nodes: cloneNodes(nodes),
    edges: cloneEdges(edges),
    selectedNodeId,
  });
  currentGraphRef.current = { nodes, edges, selectedNodeId };

  const getOutputConsoleMaxHeight = useCallback(() => {
    const workspaceHeight =
      centerWorkspaceRef.current?.clientHeight ?? window.innerHeight - 90;
    return Math.max(
      OUTPUT_CONSOLE_MIN_HEIGHT,
      workspaceHeight -
        CANVAS_TOOLBAR_HEIGHT -
        CANVAS_MIN_HEIGHT -
        OUTPUT_RESIZER_HEIGHT,
    );
  }, []);

  function cloneSnapshot(snapshot: GraphSnapshot): GraphSnapshot {
    return {
      nodes: cloneNodes(snapshot.nodes),
      edges: cloneEdges(snapshot.edges),
      selectedNodeId: snapshot.selectedNodeId,
    };
  }

  function recordHistory() {
    if (historyTransactionRef.current) return;
    historyRef.current.push(cloneSnapshot(currentGraphRef.current));
    if (historyRef.current.length > 80) historyRef.current.shift();
    redoRef.current = [];
    setHistoryDepth(historyRef.current.length);
    setRedoDepth(0);
    historyTransactionRef.current = true;
    window.queueMicrotask(() => {
      historyTransactionRef.current = false;
    });
  }

  function restoreSnapshot(snapshot: GraphSnapshot) {
    setNodes(cloneNodes(snapshot.nodes));
    setEdges(cloneEdges(snapshot.edges));
    setSelectedNodeId(snapshot.selectedNodeId);
    setSelectedEdgeId(null);
    setOpenedModuleId(null);
    setBuildState("ready");
  }

  function undoDesign() {
    const snapshot = historyRef.current.pop();
    if (!snapshot) return;
    redoRef.current.push(cloneSnapshot(currentGraphRef.current));
    restoreSnapshot(snapshot);
    setHistoryDepth(historyRef.current.length);
    setRedoDepth(redoRef.current.length);
  }

  function redoDesign() {
    const snapshot = redoRef.current.pop();
    if (!snapshot) return;
    historyRef.current.push(cloneSnapshot(currentGraphRef.current));
    restoreSnapshot(snapshot);
    setHistoryDepth(historyRef.current.length);
    setRedoDepth(redoRef.current.length);
  }

  useEffect(() => {
    function handleHistoryShortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        target?.matches("input, textarea, select")
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redoDesign();
        else undoDesign();
      } else if (key === "y") {
        event.preventDefault();
        redoDesign();
      }
    }
    window.addEventListener("keydown", handleHistoryShortcut);
    return () => window.removeEventListener("keydown", handleHistoryShortcut);
  }, []);

  useEffect(() => {
    const workspace = centerWorkspaceRef.current;
    if (!workspace) return;

    function updateOutputConsoleBounds() {
      const maxHeight = getOutputConsoleMaxHeight();
      setOutputConsoleMaxHeight(maxHeight);
      setOutputConsoleHeight((height) => Math.min(height, maxHeight));
    }

    updateOutputConsoleBounds();
    const resizeObserver = new ResizeObserver(updateOutputConsoleBounds);
    resizeObserver.observe(workspace);

    return () => resizeObserver.disconnect();
  }, [getOutputConsoleMaxHeight]);

  useEffect(
    () => () => document.body.classList.remove("output-panel-resizing"),
    [],
  );

  function clampOutputConsoleHeight(height: number) {
    return Math.min(
      getOutputConsoleMaxHeight(),
      Math.max(OUTPUT_CONSOLE_MIN_HEIGHT, height),
    );
  }

  function handleOutputResizeStart(
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    outputResizeRef.current = {
      startY: event.clientY,
      startHeight: outputConsoleHeight,
    };
    setIsOutputResizing(true);
    document.body.classList.add("output-panel-resizing");
  }

  function handleOutputResizeMove(
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    const resizeState = outputResizeRef.current;
    if (!resizeState) return;
    const nextHeight =
      resizeState.startHeight + resizeState.startY - event.clientY;
    setOutputConsoleHeight(clampOutputConsoleHeight(nextHeight));
  }

  function handleOutputResizeEnd(event: ReactPointerEvent<HTMLDivElement>) {
    if (!outputResizeRef.current) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    outputResizeRef.current = null;
    setIsOutputResizing(false);
    document.body.classList.remove("output-panel-resizing");
  }

  function handleOutputResizeKeyDown(
    event: ReactKeyboardEvent<HTMLDivElement>,
  ) {
    let nextHeight = outputConsoleHeight;
    if (event.key === "ArrowUp") nextHeight += 24;
    else if (event.key === "ArrowDown") nextHeight -= 24;
    else if (event.key === "PageUp") nextHeight += 80;
    else if (event.key === "PageDown") nextHeight -= 80;
    else if (event.key === "Home") nextHeight = OUTPUT_CONSOLE_MIN_HEIGHT;
    else if (event.key === "End") nextHeight = outputConsoleMaxHeight;
    else return;

    event.preventDefault();
    setOutputConsoleHeight(clampOutputConsoleHeight(nextHeight));
  }

  function handleNodesChange(changes: NodeChange<DesignNode>[]) {
    const startsDrag = changes.some(
      (change) => change.type === "position" && change.dragging === true,
    );
    const endsDrag = changes.some(
      (change) => change.type === "position" && change.dragging === false,
    );
    const removesNode = changes.some((change) => change.type === "remove");
    if ((startsDrag && !nodeDragHistoryRef.current) || removesNode) {
      recordHistory();
    }
    if (startsDrag) nodeDragHistoryRef.current = true;
    if (endsDrag) nodeDragHistoryRef.current = false;
    onNodesChange(changes);
  }

  function handleEdgesChange(changes: EdgeChange<DesignEdge>[]) {
    if (changes.some((change) => change.type === "remove")) recordHistory();
    onEdgesChange(changes);
  }

  const isValidConnection = useCallback(
    (connection: Connection | Edge) => {
      if (
        !connection.source ||
        !connection.target ||
        connection.source === connection.target
      ) {
        return false;
      }
      const source = findPort(
        nodes,
        connection.source,
        connection.sourceHandle ?? null,
      );
      const target = findPort(
        nodes,
        connection.target,
        connection.targetHandle ?? null,
      );
      if (!source || !target) return false;
      const targetOccupied = edges.some(
        (edge) =>
          edge.target === connection.target &&
          edge.targetHandle === connection.targetHandle,
      );
      return (
        source.port.direction === "output" &&
        target.port.direction === "input" &&
        source.port.width === target.port.width &&
        !targetOccupied
      );
    },
    [edges, nodes],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      recordHistory();
      const source = findPort(
        nodes,
        connection.source,
        connection.sourceHandle,
      );
      const target = findPort(
        nodes,
        connection.target,
        connection.targetHandle,
      );
      const role = target?.port.role ?? source?.port.role ?? "data";
      const width = source?.port.width ?? target?.port.width ?? 1;
      const signalName =
        source?.port.name ?? target?.port.name ?? "signal";
      setEdges((current) =>
        addEdge(
          {
            ...connection,
            id: "edge_" + Date.now(),
            ...edgePresentation(role, width, signalName),
          },
          current,
        ),
      );
      setBuildState("ready");
      setSelectedEdgeId(null);
    },
    [nodes, setEdges],
  );

  const handleSelectionChange = useCallback(
    ({
      nodes: selectedNodes,
      edges: selectedEdges,
    }: OnSelectionChangeParams<DesignNode, DesignEdge>) => {
      if (selectedNodes.length > 0) {
        setSelectedNodeId(selectedNodes[selectedNodes.length - 1].id);
        setSelectedEdgeId(null);
      } else if (selectedEdges.length === 1) {
        setSelectedNodeId("");
        setSelectedEdgeId(selectedEdges[0].id);
      }
    },
    [],
  );

  function addLibraryBlock(
    item: LibraryItem,
    dropPosition?: { x: number; y: number },
  ) {
    recordHistory();
    const suffix = Date.now().toString().slice(-5);
    const nextIndex = nodes.length;
    const node: DesignNode = {
      id: item.key + "_" + suffix,
      type: "rtlBlock",
      position:
        dropPosition ?? {
          x: 240 + (nextIndex % 3) * 90,
          y: 70 + (nextIndex % 4) * 95,
        },
      data: {
        ...item.data,
        instanceName:
          item.data.kind === "boundary-input" ||
          item.data.kind === "boundary-output"
            ? item.data.instanceName + "_" + suffix
            : item.data.instanceName + "_" + suffix,
        ports: item.data.ports.map((port) => ({ ...port })),
      },
    };
    setNodes((current) => [...current, node]);
    setSelectedNodeId(node.id);
    setBuildState("ready");
  }

  function startLibraryDrag(
    event: React.DragEvent<HTMLButtonElement>,
    item: LibraryItem,
  ) {
    if (openedModule) return;
    event.dataTransfer.setData("application/diagram-to-rtl-block", item.key);
    event.dataTransfer.setData("text/plain", item.key);
    event.dataTransfer.effectAllowed = "copy";
    setDraggedLibraryKey(item.key);
  }

  function handleCanvasDragOver(event: React.DragEvent<HTMLDivElement>) {
    if (openedModule) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }

  function handleCanvasDrop(event: React.DragEvent<HTMLDivElement>) {
    if (openedModule) return;
    event.preventDefault();
    const key =
      event.dataTransfer.getData("application/diagram-to-rtl-block") ||
      event.dataTransfer.getData("text/plain") ||
      draggedLibraryKey;
    const item = libraryItems.find((libraryItem) => libraryItem.key === key);
    if (!item) {
      setDraggedLibraryKey(null);
      return;
    }
    const position = screenToFlowPosition({
      x: event.clientX,
      y: event.clientY,
    });
    addLibraryBlock(item, {
      x: position.x - 100,
      y: position.y - 35,
    });
    setDraggedLibraryKey(null);
  }

  function updateSelectedData(patch: Partial<BlockData>) {
    if (!selectedNodeId) return;
    recordHistory();
    setNodes((current) =>
      current.map((node) =>
        node.id === selectedNodeId
          ? { ...node, data: { ...node.data, ...patch } }
          : node,
      ),
    );
    setBuildState("ready");
  }

  function updatePort(portId: string, patch: Partial<PortDefinition>) {
    if (!selectedNode) return;
    const ports = selectedNode.data.ports.map((port) =>
      port.id === portId ? { ...port, ...patch } : port,
    );
    updateSelectedData({ ports });
    requestAnimationFrame(() => updateNodeInternals(selectedNode.id));
  }

  function removePort(portId: string) {
    if (!selectedNode) return;
    updateSelectedData({
      ports: selectedNode.data.ports.filter((port) => port.id !== portId),
    });
    setEdges((current) =>
      current.filter(
        (edge) =>
          !(
            (edge.source === selectedNode.id &&
              edge.sourceHandle === portId) ||
            (edge.target === selectedNode.id && edge.targetHandle === portId)
          ),
      ),
    );
    setSelectedEdgeId(null);
    requestAnimationFrame(() => updateNodeInternals(selectedNode.id));
  }

  function removeEdge(edgeId: string) {
    recordHistory();
    setEdges((current) => current.filter((edge) => edge.id !== edgeId));
    setSelectedEdgeId(null);
    setBuildState("ready");
  }

  function addPort() {
    if (!selectedNode || !newPortName.trim()) return;
    const port: PortDefinition = {
      id: toSvIdentifier(newPortName, "port") + "_" + Date.now().toString().slice(-4),
      name: toSvIdentifier(newPortName, "new_port"),
      direction: newPortDirection,
      width:
        newPortRole === "clock" ||
        newPortRole === "reset" ||
        newPortRole === "control"
          ? 1
          : Math.max(1, Math.min(1024, Number(newPortWidth) || 1)),
      required: true,
      role: newPortRole,
    };
    updateSelectedData({ ports: [...selectedNode.data.ports, port] });
    setNewPortName("new_port");
    requestAnimationFrame(() => updateNodeInternals(selectedNode.id));
  }

  function removeSelectedNode() {
    if (!selectedNode) return;
    recordHistory();
    if (openedModuleId === selectedNode.id) setOpenedModuleId(null);
    setNodes((current) => current.filter((node) => node.id !== selectedNode.id));
    setEdges((current) =>
      current.filter(
        (edge) =>
          edge.source !== selectedNode.id && edge.target !== selectedNode.id,
      ),
    );
    setSelectedNodeId("");
    setSelectedEdgeId(null);
    setBuildState("ready");
  }

  function updateDataWidth(width: number) {
    if (!selectedNode) return;
    const normalizedWidth = Math.max(1, Math.min(1024, width || 1));
    updateSelectedData({
      ports: selectedNode.data.ports.map((port) =>
        port.role === "clock" ||
        port.role === "reset" ||
        port.role === "control"
          ? port
          : { ...port, width: normalizedWidth },
      ),
    });
    requestAnimationFrame(() => updateNodeInternals(selectedNode.id));
  }

  async function generateRtl() {
    setBuildState("running");
    setBottomTab("diagnostics");
    await new Promise((resolve) => window.setTimeout(resolve, 650));
    const nextDiagnostics = validateDesign(nodes, edges);
    const hasErrors = nextDiagnostics.some(
      (diagnostic) => diagnostic.severity === "error",
    );
    if (hasErrors) {
      setBuildState("failed");
      return;
    }
    const nextArtifacts = emitArtifacts(nodes, edges);
    setArtifacts(nextArtifacts);
    setSelectedArtifact("top.sv");
    setBuildState("passed");
    setBottomTab("rtl");
  }

  function resetDesign() {
    recordHistory();
    setOpenedModuleId(null);
    setSelectedEdgeId(null);
    setNodes(cloneNodes(initialNodes));
    setEdges(cloneEdges(initialEdges));
    setSelectedNodeId("fifo0");
    setArtifacts(emitArtifacts(initialNodes, initialEdges));
    setSelectedArtifact("top.sv");
    setBuildState("ready");
  }

  function enterModule(nodeId: string) {
    const node = nodes.find((item) => item.id === nodeId);
    if (
      !node ||
      node.data.kind === "boundary-input" ||
      node.data.kind === "boundary-output"
    ) {
      return;
    }
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setOpenedModuleId(node.id);
  }

  async function copyArtifact() {
    if (!activeArtifact) return;
    await navigator.clipboard.writeText(activeArtifact.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }

  function downloadAllRtl() {
    const rtlFiles = Object.fromEntries(
      artifacts.map((artifact) => [
        "rtl/" + artifact.name,
        strToU8(artifact.code),
      ]),
    );
    const zipBytes = zipSync(rtlFiles, { level: 6 });
    const zipBuffer = zipBytes.buffer.slice(
      zipBytes.byteOffset,
      zipBytes.byteOffset + zipBytes.byteLength,
    ) as ArrayBuffer;
    downloadBlob(
      "diagram-to-rtl.zip",
      new Blob([zipBuffer], { type: "application/zip" }),
    );
  }

  const filteredLibrary = libraryItems.filter((item) =>
    (item.label + " " + item.summary + " " + item.category)
      .toLowerCase()
      .includes(libraryQuery.toLowerCase()),
  );
  const categories = ["I/O", "Logic", "Storage", "IP", "AI"];

  return (
    <main className="studio-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark">
            <Cable size={20} strokeWidth={2.2} />
          </div>
          <div className="brand-copy">
            <strong>Diagram to RTL</strong>
            <span>Typed diagrams to SystemVerilog</span>
          </div>
          <span className="prototype-pill">PROTOTYPE</span>
        </div>

        <div className="design-title">
          <span>Projects</span>
          <ChevronDown size={14} />
          <strong>stream_fifo_pipeline</strong>
          <span className="save-state">
            <Check size={12} /> 로컬 저장됨
          </span>
        </div>

        <div className="top-actions">
          <button
            className="icon-button"
            onClick={undoDesign}
            disabled={historyDepth === 0}
            aria-label="실행 취소"
            title="실행 취소 (Ctrl+Z)"
          >
            <Undo2 size={16} />
          </button>
          <button
            className="icon-button"
            onClick={redoDesign}
            disabled={redoDepth === 0}
            aria-label="다시 실행"
            title="다시 실행 (Ctrl+Shift+Z)"
          >
            <Redo2 size={16} />
          </button>
          <button className="icon-button" onClick={resetDesign} aria-label="예제 설계 초기화">
            <RefreshCcw size={16} />
          </button>
          <button
            className="secondary-button"
            onClick={() =>
              downloadText(
                "stream_fifo_pipeline.design.json",
                JSON.stringify(buildIr(nodes, edges), null, 2),
              )
            }
          >
            <Download size={15} /> IR 내보내기
          </button>
          <button
            className="save-all-button"
            onClick={downloadAllRtl}
            title="생성된 Top과 모든 모듈 RTL을 개별 파일로 묶어 ZIP 저장"
          >
            <Download size={15} /> <span>RTL ZIP 저장</span>
          </button>
          <button
            className="generate-button"
            onClick={generateRtl}
            disabled={buildState === "running"}
          >
            {buildState === "running" ? (
              <span className="button-spinner" />
            ) : (
              <Sparkles size={16} />
            )}
            {buildState === "running" ? "설계 분석 중" : "RTL 생성"}
          </button>
        </div>
      </header>

      <div className="workspace-grid">
        <aside className="library-panel">
          <div className="panel-title">
            <div>
              <span className="eyebrow">BLOCK LIBRARY</span>
              <h2>구성 요소</h2>
            </div>
            <Layers3 size={18} />
          </div>
          <label className="search-box">
            <Search size={15} />
            <input
              aria-label="블록 검색"
              value={libraryQuery}
              onChange={(event) => setLibraryQuery(event.target.value)}
              placeholder="블록 검색"
            />
            {libraryQuery && (
              <button onClick={() => setLibraryQuery("")} aria-label="검색어 지우기">
                <X size={13} />
              </button>
            )}
          </label>

          <div className="library-scroll">
            {categories.map((category) => {
              const items = filteredLibrary.filter(
                (item) => item.category === category,
              );
              if (!items.length) return null;
              return (
                <section className="library-category" key={category}>
                  <div className="category-label">
                    <span>{category}</span>
                    <span>{items.length}</span>
                  </div>
                  <div className="library-list">
                    {items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          className={
                            "library-item " +
                            (draggedLibraryKey === item.key
                              ? "library-item-dragging"
                              : "")
                          }
                          key={item.key}
                          style={
                            {
                              "--library-accent": item.data.accent,
                            } as React.CSSProperties
                          }
                          onClick={() => addLibraryBlock(item)}
                          disabled={Boolean(openedModule)}
                          draggable={!openedModule}
                          onDragStart={(event) =>
                            startLibraryDrag(event, item)
                          }
                          onDragEnd={() => setDraggedLibraryKey(null)}
                          title={
                            openedModule
                              ? "Top으로 돌아간 후 블록을 추가할 수 있습니다"
                              : "클릭하거나 캔버스로 드래그해 추가"
                          }
                        >
                          <span
                            className="library-icon"
                            style={{ color: item.data.accent }}
                          >
                            <Icon size={17} />
                          </span>
                          <span>
                            <span className="library-title-row">
                              <strong>{item.label}</strong>
                              <em
                                className={
                                  "library-circuit-tag library-circuit-" +
                                  item.data.circuitType
                                }
                              >
                                {item.data.circuitType === "sequential"
                                  ? "SEQ"
                                  : item.data.circuitType === "combinational"
                                    ? "COMB"
                                    : "I/O"}
                              </em>
                            </span>
                            <small>{item.summary}</small>
                          </span>
                          <Plus className="library-add" size={14} />
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          <div className="library-tip">
            <Zap size={15} />
            <div>
              <strong>연결 규칙 활성화</strong>
              <span>
                블록을 클릭하거나 캔버스로 드래그하세요. 방향과 bit width가
                맞는 포트만 연결됩니다.
              </span>
            </div>
          </div>
        </aside>

        <section
          className="center-workspace"
          ref={centerWorkspaceRef}
          style={
            {
              "--output-console-height": outputConsoleHeight + "px",
            } as CSSProperties
          }
        >
          <div className="canvas-toolbar">
            <div className="canvas-breadcrumb">
              <Box size={15} />
              <button onClick={() => setOpenedModuleId(null)}>system_top</button>
              {openedModule ? (
                <>
                  <span>/</span>
                  <strong>{openedModule.data.moduleName}</strong>
                  <span>/ logic</span>
                </>
              ) : (
                <>
                  <span>/</span>
                  <strong>architecture</strong>
                </>
              )}
            </div>
            <div className="canvas-stats">
              <span>{canvasNodes.length} blocks</span>
              <span className="stat-dot" />
              <span>{canvasEdges.length} nets</span>
              <span
                className={
                  "graph-status " +
                  (!openedModule && errorCount ? "graph-status-error" : "")
                }
              >
                {!openedModule && errorCount ? (
                  <CircleAlert size={13} />
                ) : (
                  <CircleCheck size={13} />
                )}
                {openedModule
                  ? "Module logic"
                  : errorCount
                    ? errorCount + " errors"
                    : "Graph valid"}
              </span>
            </div>
          </div>

          <div
            className={
              "flow-canvas " +
              (draggedLibraryKey && !openedModule
                ? "flow-canvas-drop-active"
                : "") +
              (openedModule ? " hierarchy-detail-view" : "") +
              (isConnecting ? " connection-in-progress" : "")
            }
            onDragOver={openedModule ? undefined : handleCanvasDragOver}
            onDrop={openedModule ? undefined : handleCanvasDrop}
          >
            <ReactFlow
              key={openedModule?.id ?? "system_top"}
              nodes={canvasNodes}
              edges={canvasEdges}
              nodeTypes={nodeTypes}
              onNodesChange={openedModule ? undefined : handleNodesChange}
              onEdgesChange={openedModule ? undefined : handleEdgesChange}
              onConnect={openedModule ? undefined : onConnect}
              onSelectionChange={
                openedModule ? undefined : handleSelectionChange
              }
              onConnectStart={
                openedModule ? undefined : () => setIsConnecting(true)
              }
              onConnectEnd={() => setIsConnecting(false)}
              isValidConnection={isValidConnection}
              onNodeClick={
                openedModule
                  ? undefined
                  : (_, node) => {
                      setSelectedNodeId(node.id);
                      setSelectedEdgeId(null);
                    }
              }
              onEdgeClick={
                openedModule
                  ? undefined
                  : (_, edge) => setSelectedEdgeId(edge.id)
              }
              onEdgeDoubleClick={
                openedModule
                  ? undefined
                  : (_, edge) => removeEdge(edge.id)
              }
              onEdgesDelete={() => {
                setSelectedEdgeId(null);
                setBuildState("ready");
              }}
              onNodeDoubleClick={
                openedModule ? undefined : (_, node) => enterModule(node.id)
              }
              onPaneClick={
                openedModule
                  ? undefined
                  : () => {
                      setSelectedNodeId("");
                      setSelectedEdgeId(null);
                    }
              }
              nodesDraggable={!openedModule}
              nodesConnectable={!openedModule}
              selectionOnDrag={!openedModule}
              selectionMode={SelectionMode.Partial}
              panOnDrag={openedModule ? true : [1, 2]}
              autoPanOnSelection={!openedModule}
              connectionRadius={38}
              connectionLineStyle={{
                stroke: "#8da6ff",
                strokeWidth: 2.6,
                filter: "drop-shadow(0 0 5px rgba(110, 134, 255, 0.7))",
              }}
              fitView
              fitViewOptions={{ padding: openedModule ? 0.28 : 0.18 }}
              minZoom={0.35}
              maxZoom={1.8}
              defaultEdgeOptions={{
                type: "step",
                animated: false,
                interactionWidth: 32,
                style: edgeStyle,
                markerEnd: {
                  type: MarkerType.ArrowClosed,
                  color: "#8da6ff",
                },
              }}
              deleteKeyCode={openedModule ? [] : ["Backspace", "Delete"]}
            >
              <Background
                color="#29344e"
                gap={22}
                size={1.2}
                variant={BackgroundVariant.Dots}
              />
              <Controls
                position="bottom-left"
                showInteractive={false}
                className="flow-controls"
              />
              <MiniMap
                pannable
                zoomable
                position="bottom-right"
                className="flow-minimap"
                maskColor="rgba(7, 12, 26, 0.76)"
                nodeColor={(node) =>
                  (node.data as BlockData).accent ?? "#8da6ff"
                }
              />
            </ReactFlow>
            <div
              className={
                "top-module-boundary " +
                (openedModule ? "module-body-boundary" : "")
              }
              aria-label={
                openedModule
                  ? openedModule.data.moduleName + " 내부 로직 경계"
                  : "system_top 모듈 경계"
              }
            >
              <div className="top-boundary-heading">
                <span className="top-boundary-kicker">
                  {openedModule ? <Braces size={11} /> : <Box size={11} />}
                  {openedModule ? "MODULE BODY" : "TOP MODULE"}
                </span>
                <strong>
                  {openedModule ? openedModule.data.moduleName : "system_top"}
                </strong>
                <em>
                  {openedModule ? (
                    <>{openedModule.data.operation}</>
                  ) : (
                    <>
                      {internalModuleCount} module instance
                      {internalModuleCount === 1 ? "" : "s"} · {edges.length}{" "}
                      nets
                    </>
                  )}
                </em>
              </div>
              <span className="top-io-rail top-input-rail">
                {openedModule ? "MODULE INPUTS" : "TOP INPUT PORTS"}
              </span>
              <span className="top-io-rail top-output-rail">
                {openedModule ? "MODULE OUTPUTS" : "TOP OUTPUT PORTS"}
              </span>
              <div className="top-boundary-note">
                <Braces size={11} />
                <span>
                  {openedModule
                    ? "상위 system_top에서 " +
                      openedModule.data.instanceName +
                      "로 instance"
                    : "모든 내부 블록은 system_top.sv에 instance 됩니다"}
                </span>
              </div>
            </div>
            <div className="canvas-hint">
              {openedModule ? (
                <Braces size={14} />
              ) : selectedNodeCount > 1 ? (
                <Layers3 size={14} />
              ) : (
                <Cable size={14} />
              )}
              {openedModule
                ? openedModule.data.title + " 내부 RTL 로직"
                : selectedNodeCount > 1
                  ? selectedNodeCount +
                    "개 모듈 선택 · 드래그로 함께 이동 · Delete로 삭제"
                  : isConnecting
                    ? "호환 포트 근처에서 놓으면 자동으로 붙습니다"
                    : "빈 캔버스 드래그로 다중 선택 · 포트 드래그로 연결"}
            </div>
            {selectedEdge && !openedModule && (
              <button
                className="edge-delete-button"
                onClick={() => removeEdge(selectedEdge.id)}
                title="선택한 연결 삭제"
              >
                <Trash2 size={13} />
                연결 삭제
                <kbd>Del</kbd>
              </button>
            )}
            {draggedLibraryKey && !openedModule && (
              <div className="canvas-drop-overlay">
                <div>
                  <Plus size={22} />
                  <strong>이 위치에 블록 추가</strong>
                  <span>원하는 위치에서 놓으세요</span>
                </div>
              </div>
            )}
            <div className="schematic-legend" aria-label="회로 표시 범례">
              <div className="legend-types">
                <span className="legend-type legend-seq">
                  <Clock3 size={10} /> SEQ
                </span>
                <span className="legend-copy">clocked state</span>
                <span className="legend-type legend-comb">
                  <Zap size={10} /> COMB
                </span>
                <span className="legend-copy">pure logic</span>
              </div>
              <div className="legend-wires">
                <span><i className="wire-sample wire-clock" />CLK</span>
                <span><i className="wire-sample wire-reset" />RST</span>
                <span><i className="wire-sample wire-data" />DATA/BUS</span>
              </div>
            </div>
          </div>

          <div
            className={
              "output-resizer " +
              (isOutputResizing ? "output-resizer-active" : "")
            }
            role="separator"
            aria-label="RTL 출력 영역 높이 조절"
            aria-orientation="horizontal"
            aria-valuemin={OUTPUT_CONSOLE_MIN_HEIGHT}
            aria-valuemax={Math.round(outputConsoleMaxHeight)}
            aria-valuenow={Math.round(outputConsoleHeight)}
            tabIndex={0}
            title="위아래로 드래그하여 RTL 영역 높이 조절 · 더블 클릭하여 초기화"
            onPointerDown={handleOutputResizeStart}
            onPointerMove={handleOutputResizeMove}
            onPointerUp={handleOutputResizeEnd}
            onPointerCancel={handleOutputResizeEnd}
            onKeyDown={handleOutputResizeKeyDown}
            onDoubleClick={() =>
              setOutputConsoleHeight(
                clampOutputConsoleHeight(OUTPUT_CONSOLE_DEFAULT_HEIGHT),
              )
            }
          >
            <span className="output-resizer-grip" />
          </div>

          <div className="output-console">
            <div className="console-tabs">
              <button
                className={bottomTab === "rtl" ? "active" : ""}
                onClick={() => setBottomTab("rtl")}
              >
                <Code2 size={14} /> Generated RTL
              </button>
              <button
                className={bottomTab === "diagnostics" ? "active" : ""}
                onClick={() => setBottomTab("diagnostics")}
              >
                <CircleCheck size={14} /> 검증 결과
                {(errorCount > 0 || warningCount > 0) && (
                  <span className="tab-count">
                    {errorCount + warningCount}
                  </span>
                )}
              </button>
              <div className="build-state">
                {buildState === "passed" && (
                  <>
                    <CircleCheck size={13} /> Generation passed
                  </>
                )}
                {buildState === "failed" && (
                  <>
                    <CircleAlert size={13} /> Fix graph errors
                  </>
                )}
                {buildState === "ready" && (
                  <>
                    <Clock3 size={13} /> Regenerate after edits
                  </>
                )}
                {buildState === "running" && (
                  <>
                    <span className="mini-spinner" /> Agent working
                  </>
                )}
              </div>
            </div>

            {bottomTab === "rtl" ? (
              <div className="code-workspace">
                <div className="file-list">
                  <span className="file-list-title">RTL OUTPUT</span>
                  {artifacts.map((artifact) => (
                    <button
                      key={artifact.name}
                      className={
                        artifact.name === activeArtifact?.name ? "active" : ""
                      }
                      onClick={() => setSelectedArtifact(artifact.name)}
                    >
                      <FileCode2 size={14} />
                      {artifact.name}
                    </button>
                  ))}
                </div>
                <div className="code-panel">
                  <div className="code-panel-header">
                    <span>rtl/{activeArtifact?.name}</span>
                    <div>
                      <button onClick={copyArtifact}>
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                        {copied ? "복사됨" : "복사"}
                      </button>
                      <button
                        onClick={() =>
                          activeArtifact &&
                          downloadText(activeArtifact.name, activeArtifact.code)
                        }
                      >
                        <Download size={13} /> 저장
                      </button>
                    </div>
                  </div>
                  <pre>
                    <code>{activeArtifact?.code}</code>
                  </pre>
                </div>
              </div>
            ) : (
              <div className="diagnostics-list">
                {diagnostics.map((diagnostic) => (
                  <div
                    className={"diagnostic diagnostic-" + diagnostic.severity}
                    key={diagnostic.id}
                  >
                    <span className="diagnostic-icon">
                      {diagnostic.severity === "error" ? (
                        <CircleAlert size={16} />
                      ) : diagnostic.severity === "warning" ? (
                        <CircleAlert size={16} />
                      ) : (
                        <CircleCheck size={16} />
                      )}
                    </span>
                    <div>
                      <strong>{diagnostic.title}</strong>
                      <span>{diagnostic.detail}</span>
                    </div>
                  </div>
                ))}
                <div className="diagnostic diagnostic-tool">
                  <Braces size={16} />
                  <div>
                    <strong>Prototype validation</strong>
                    <span>
                      현재 버전은 구조 검사를 수행합니다. Verilator/Yosys worker는
                      다음 단계에서 연결할 수 있습니다.
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        <aside className="inspector-panel">
          <div className="panel-title inspector-title">
            <div>
              <span className="eyebrow">INSPECTOR</span>
              <h2>{selectedNode ? "블록 속성" : "선택 없음"}</h2>
            </div>
            <Settings2 size={18} />
          </div>

          {selectedNode ? (
            <div className="inspector-scroll">
              <div className="selection-card">
                <span
                  className="selection-icon"
                  style={{ color: selectedNode.data.accent }}
                >
                  {selectedNode.data.kind === "custom" ? (
                    <Sparkles size={18} />
                  ) : (
                    <SquareFunction size={18} />
                  )}
                </span>
                <div>
                  <strong>{selectedNode.data.title}</strong>
                  <span>
                    {selectedNode.data.libraryKey} ·{" "}
                    {selectedNode.data.circuitType === "sequential"
                      ? "SEQ"
                      : selectedNode.data.circuitType === "combinational"
                        ? "COMB"
                        : "I/O"}
                  </span>
                </div>
                <button onClick={removeSelectedNode} aria-label="블록 삭제">
                  <Trash2 size={15} />
                </button>
              </div>

              {selectedNode.data.kind !== "boundary-input" &&
                selectedNode.data.kind !== "boundary-output" && (
                  <button
                    className="hierarchy-open-button"
                    onClick={() =>
                      openedModule
                        ? setOpenedModuleId(null)
                        : enterModule(selectedNode.id)
                    }
                  >
                    <Braces size={14} />
                    <span>
                      <strong>
                        {openedModule ? "SYSTEM TOP으로 돌아가기" : "내부 로직 열기"}
                      </strong>
                      <small>
                        {openedModule
                          ? "system_top / architecture"
                          : selectedNode.data.moduleName + " / logic"}
                      </small>
                    </span>
                  </button>
                )}

              <section className="inspector-section">
                <div className="section-heading">
                  <span>IDENTITY</span>
                  <Minus size={13} />
                </div>
                <label className="field">
                  <span>표시 이름</span>
                  <input
                    value={selectedNode.data.title}
                    onChange={(event) =>
                      updateSelectedData({ title: event.target.value })
                    }
                  />
                </label>
                {selectedNode.data.kind !== "boundary-input" &&
                  selectedNode.data.kind !== "boundary-output" && (
                    <>
                      <label className="field">
                        <span>Instance name</span>
                        <input
                          className="mono-input"
                          value={selectedNode.data.instanceName}
                          onChange={(event) =>
                            updateSelectedData({
                              instanceName: toSvIdentifier(
                                event.target.value,
                                "u_block",
                              ),
                            })
                          }
                        />
                      </label>
                      <label className="field">
                        <span>Module name</span>
                        <input
                          className="mono-input"
                          value={selectedNode.data.moduleName}
                          onChange={(event) =>
                            updateSelectedData({
                              moduleName: toSvIdentifier(
                                event.target.value,
                                "generated_block",
                              ),
                            })
                          }
                        />
                      </label>
                    </>
                  )}
              </section>

              <section className="inspector-section">
                <div className="section-heading">
                  <span>CIRCUIT CONTRACT</span>
                  <Minus size={13} />
                </div>
                {selectedNode.data.circuitType !== "io" && (
                  <div className="circuit-type-control">
                    <span>회로 분류</span>
                    <div>
                      <button
                        className={
                          selectedNode.data.circuitType === "combinational"
                            ? "active comb"
                            : ""
                        }
                        onClick={() =>
                          updateSelectedData({
                            circuitType: "combinational",
                            latency: 0,
                          })
                        }
                      >
                        <Zap size={12} /> 조합회로
                        <small>COMB</small>
                      </button>
                      <button
                        className={
                          selectedNode.data.circuitType === "sequential"
                            ? "active seq"
                            : ""
                        }
                        onClick={() =>
                          updateSelectedData({
                            circuitType: "sequential",
                            latency: Math.max(1, selectedNode.data.latency),
                          })
                        }
                      >
                        <Clock3 size={12} /> 순차회로
                        <small>SEQ</small>
                      </button>
                    </div>
                  </div>
                )}
                <label className="field">
                  <span>회로 동작식 / 요약</span>
                  <input
                    className="mono-input"
                    value={selectedNode.data.operation}
                    onChange={(event) =>
                      updateSelectedData({ operation: event.target.value })
                    }
                    placeholder="예: Q ← Q + DATA"
                  />
                </label>
                <label className="field">
                  <span>동작 설명</span>
                  <textarea
                    rows={4}
                    value={selectedNode.data.description}
                    onChange={(event) =>
                      updateSelectedData({ description: event.target.value })
                    }
                  />
                </label>
                <label className="field">
                  <span>Data width</span>
                  <div className="number-field">
                    <input
                      type="number"
                      min={1}
                      max={1024}
                      value={
                        selectedNode.data.ports.find(
                          (port) =>
                            port.role !== "clock" &&
                            port.role !== "reset" &&
                            port.role !== "control",
                        )?.width ?? 1
                      }
                      onChange={(event) =>
                        updateDataWidth(Number(event.target.value))
                      }
                    />
                    <span>bits</span>
                  </div>
                </label>
                {selectedNode.data.circuitType !== "io" && (
                  <label className="field">
                    <span>Latency</span>
                    <div className="number-field">
                      <input
                        type="number"
                        min={0}
                        max={64}
                        value={selectedNode.data.latency}
                        onChange={(event) =>
                          updateSelectedData({
                            latency: Math.max(
                              0,
                              Number(event.target.value) || 0,
                            ),
                          })
                        }
                      />
                      <span>cycles</span>
                    </div>
                  </label>
                )}
              </section>

              <section className="inspector-section">
                <div className="section-heading">
                  <span>PORTS</span>
                  <span className="section-count">
                    {selectedNode.data.ports.length}
                  </span>
                </div>
                <div className="port-editor-list">
                  {selectedNode.data.ports.map((port) => (
                    <div className="port-editor-row" key={port.id}>
                      <span className={"direction-badge " + port.direction}>
                        {port.direction === "input" ? "IN" : "OUT"}
                      </span>
                      <select
                        className="port-role-select"
                        aria-label={port.name + " 신호 역할"}
                        value={port.role ?? "data"}
                        onChange={(event) => {
                          const role = event.target
                            .value as NonNullable<PortDefinition["role"]>;
                          updatePort(port.id, {
                            role,
                            width:
                              role === "clock" ||
                              role === "reset" ||
                              role === "control"
                                ? 1
                                : port.width,
                          });
                        }}
                      >
                        <option value="data">DATA</option>
                        <option value="control">CTRL</option>
                        <option value="clock">CLK</option>
                        <option value="reset">RST</option>
                      </select>
                      <input
                        aria-label={port.name + " 포트 이름"}
                        value={port.name}
                        onChange={(event) =>
                          updatePort(port.id, {
                            name: toSvIdentifier(event.target.value, "port"),
                          })
                        }
                      />
                      <div className="port-width-input">
                        <input
                          aria-label={port.name + " 비트 폭"}
                          type="number"
                          min={1}
                          max={1024}
                          value={port.width}
                          disabled={
                            port.role === "clock" ||
                            port.role === "reset" ||
                            port.role === "control"
                          }
                          onChange={(event) =>
                            updatePort(port.id, {
                              width: Math.max(1, Number(event.target.value) || 1),
                            })
                          }
                        />
                        <span>b</span>
                      </div>
                      <button
                        onClick={() => removePort(port.id)}
                        aria-label={port.name + " 포트 삭제"}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="add-port-card">
                  <div className="add-port-label">
                    <span>
                      <Plus size={12} /> NEW PORT
                    </span>
                    <small>방향 · 역할 · 이름 · bit width를 지정하세요.</small>
                  </div>
                  <div className="add-port-top">
                    <select
                      aria-label="새 포트 방향"
                      value={newPortDirection}
                      onChange={(event) =>
                        setNewPortDirection(
                          event.target.value as PortDirection,
                        )
                      }
                    >
                      <option value="input">Input</option>
                      <option value="output">Output</option>
                    </select>
                    <select
                      aria-label="새 포트 역할"
                      value={newPortRole}
                      onChange={(event) =>
                        setNewPortRole(
                          event.target
                            .value as NonNullable<PortDefinition["role"]>,
                        )
                      }
                    >
                      <option value="data">DATA</option>
                      <option value="control">CTRL</option>
                      <option value="clock">CLK</option>
                      <option value="reset">RST</option>
                    </select>
                    <input
                      aria-label="새 포트 이름"
                      value={newPortName}
                      onChange={(event) => setNewPortName(event.target.value)}
                      placeholder="port_name"
                    />
                    <div className="port-width-input">
                      <input
                        aria-label="새 포트 비트 폭"
                        type="number"
                        min={1}
                        max={1024}
                        value={newPortWidth}
                        disabled={
                          newPortRole === "clock" ||
                          newPortRole === "reset" ||
                          newPortRole === "control"
                        }
                        onChange={(event) =>
                          setNewPortWidth(Number(event.target.value))
                        }
                      />
                      <span>b</span>
                    </div>
                  </div>
                  <button className="add-port-button" onClick={addPort}>
                    <Plus size={14} /> 포트 추가
                  </button>
                </div>
              </section>

              <div className="agent-note">
                <Sparkles size={16} />
                <div>
                  <strong>Agent contract</strong>
                  <span>
                    생성기는 이 포트와 동작 설명을 변경하지 않고 RTL을
                    작성합니다.
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-inspector">
              <Box size={28} />
              <strong>블록을 선택하세요</strong>
              <span>캔버스의 블록을 클릭하면 포트와 동작을 편집할 수 있습니다.</span>
            </div>
          )}
        </aside>
      </div>

      <footer className="statusbar">
        <span>
          <span className="status-indicator" />
          Local generator online
        </span>
        <span>SystemVerilog · single clock domain</span>
        <span>IR schema v1.0</span>
      </footer>
    </main>
  );
}

export default function RtlStudio() {
  return (
    <ReactFlowProvider>
      <StudioInner />
    </ReactFlowProvider>
  );
}
