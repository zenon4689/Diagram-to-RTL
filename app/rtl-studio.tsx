"use client";

import { useCallback, useMemo, useState } from "react";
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
  addEdge,
  useEdgesState,
  useNodesState,
  useUpdateNodeInternals,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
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
  Search,
  Settings2,
  Sparkles,
  SquareFunction,
  Trash2,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";

type PortDirection = "input" | "output";
type BlockKind =
  | "boundary-input"
  | "boundary-output"
  | "logic"
  | "storage"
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
      description: "두 입력을 조합 논리로 더합니다.",
      accent: "#ff8b67",
      ports: [
        { id: "a", name: "a", direction: "input", width: 16, required: true, role: "data" },
        { id: "b", name: "b", direction: "input", width: 16, required: true, role: "data" },
        { id: "y", name: "y", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
  {
    key: "mux",
    label: "2:1 Mux",
    summary: "선택 신호 기반 분기",
    category: "Logic",
    icon: GitBranch,
    data: {
      title: "2:1 Mux",
      instanceName: "u_mux",
      moduleName: "mux2",
      libraryKey: "mux",
      kind: "logic",
      description: "sel 값에 따라 a 또는 b를 출력합니다.",
      accent: "#f7b955",
      ports: [
        { id: "a", name: "a", direction: "input", width: 16, required: true, role: "data" },
        { id: "b", name: "b", direction: "input", width: 16, required: true, role: "data" },
        { id: "sel", name: "sel", direction: "input", width: 1, required: true, role: "control" },
        { id: "y", name: "y", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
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
      description: "이 블록이 수행할 동작을 자연어로 설명하세요.",
      accent: "#df80ff",
      ports: [
        { id: "in_data", name: "in_data", direction: "input", width: 16, required: true, role: "data" },
        { id: "out_data", name: "out_data", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
];

const initialNodes: DesignNode[] = [
  {
    id: "clk_source",
    type: "rtlBlock",
    position: { x: 20, y: 28 },
    data: {
      title: "Clock",
      instanceName: "clk_source",
      moduleName: "top_input",
      libraryKey: "top-input",
      kind: "boundary-input",
      description: "시스템 기준 clock",
      accent: "#63e6be",
      ports: [
        { id: "clk", name: "clk", direction: "output", width: 1, required: true, role: "clock" },
      ],
    },
  },
  {
    id: "reset_source",
    type: "rtlBlock",
    position: { x: 20, y: 150 },
    data: {
      title: "Reset",
      instanceName: "reset_source",
      moduleName: "top_input",
      libraryKey: "top-input",
      kind: "boundary-input",
      description: "Active-low asynchronous reset",
      accent: "#63e6be",
      ports: [
        { id: "rst_n", name: "rst_n", direction: "output", width: 1, required: true, role: "reset" },
      ],
    },
  },
  {
    id: "data_source",
    type: "rtlBlock",
    position: { x: 20, y: 286 },
    data: {
      title: "Sample Data",
      instanceName: "sample_data_source",
      moduleName: "top_input",
      libraryKey: "top-input",
      kind: "boundary-input",
      description: "16-bit sample stream",
      accent: "#63e6be",
      ports: [
        { id: "sample_data", name: "sample_data", direction: "output", width: 16, required: true, role: "data" },
      ],
    },
  },
  {
    id: "acc0",
    type: "rtlBlock",
    position: { x: 360, y: 118 },
    data: {
      title: "Accumulator",
      instanceName: "u_acc0",
      moduleName: "accumulator",
      libraryKey: "accumulator",
      kind: "storage",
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
    id: "result_sink",
    type: "rtlBlock",
    position: { x: 730, y: 188 },
    data: {
      title: "Accumulated Result",
      instanceName: "result_sink",
      moduleName: "top_output",
      libraryKey: "top-output",
      kind: "boundary-output",
      description: "Top-level 누적 결과",
      accent: "#ffd166",
      ports: [
        { id: "accumulated_data", name: "accumulated_data", direction: "input", width: 16, required: true, role: "data" },
      ],
    },
  },
];

const initialEdges: DesignEdge[] = [
  {
    id: "e_clk_acc",
    source: "clk_source",
    sourceHandle: "clk",
    target: "acc0",
    targetHandle: "clk",
    animated: true,
    style: edgeStyle,
    markerEnd: { type: MarkerType.ArrowClosed, color: "#8da6ff" },
  },
  {
    id: "e_rst_acc",
    source: "reset_source",
    sourceHandle: "rst_n",
    target: "acc0",
    targetHandle: "rst_n",
    animated: true,
    style: edgeStyle,
    markerEnd: { type: MarkerType.ArrowClosed, color: "#8da6ff" },
  },
  {
    id: "e_data_acc",
    source: "data_source",
    sourceHandle: "sample_data",
    target: "acc0",
    targetHandle: "data_in",
    animated: true,
    style: edgeStyle,
    markerEnd: { type: MarkerType.ArrowClosed, color: "#8da6ff" },
  },
  {
    id: "e_acc_out",
    source: "acc0",
    sourceHandle: "data_out",
    target: "result_sink",
    targetHandle: "accumulated_data",
    animated: true,
    style: edgeStyle,
    markerEnd: { type: MarkerType.ArrowClosed, color: "#8da6ff" },
  },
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
    style: { ...edgeStyle },
    markerEnd: { type: MarkerType.ArrowClosed, color: "#8da6ff" },
  }));
}

function RtlBlockNode({ data, selected }: NodeProps<DesignNode>) {
  const isBoundary =
    data.kind === "boundary-input" || data.kind === "boundary-output";

  return (
    <div
      className={"rtl-node " + (selected ? "rtl-node-selected" : "") + (isBoundary ? " rtl-node-boundary" : "")}
      style={{ "--node-accent": data.accent } as React.CSSProperties}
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
          ) : data.kind === "custom" ? (
            <Sparkles size={15} />
          ) : (
            <SquareFunction size={15} />
          )}
        </div>
        <div>
          <strong>{data.title}</strong>
          <span>{isBoundary ? "TOP PORT" : data.instanceName}</span>
        </div>
      </div>
      <div className="node-ports">
        {data.ports.map((port) => (
          <div className={"node-port-row node-port-" + port.direction} key={port.id}>
            {port.direction === "input" && (
              <Handle
                id={port.id}
                type="target"
                position={Position.Left}
                className="rtl-handle"
              />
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
    "// Generated by RTL Forge",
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
  } else if (node.data.libraryKey === "adder") {
    const a = toSvIdentifier(inputs[0]?.name ?? "a", "a");
    const b = toSvIdentifier(inputs[1]?.name ?? "b", "b");
    lines.push("  assign " + outputName + " = " + a + " + " + b + ";");
  } else if (node.data.libraryKey === "mux") {
    const dataInputs = inputs.filter((port) => port.role !== "control");
    const select = inputs.find((port) => port.role === "control");
    lines.push(
      "  assign " +
        outputName +
        " = " +
        toSvIdentifier(select?.name ?? "sel", "sel") +
        " ? " +
        toSvIdentifier(dataInputs[1]?.name ?? "b", "b") +
        " : " +
        toSvIdentifier(dataInputs[0]?.name ?? "a", "a") +
        ";",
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
    "// Generated by RTL Forge",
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
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function StudioInner() {
  const [nodes, setNodes, onNodesChange] = useNodesState<DesignNode>(
    cloneNodes(initialNodes),
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<DesignEdge>(
    cloneEdges(initialEdges),
  );
  const updateNodeInternals = useUpdateNodeInternals();
  const [selectedNodeId, setSelectedNodeId] = useState("acc0");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [newPortName, setNewPortName] = useState("new_port");
  const [newPortDirection, setNewPortDirection] =
    useState<PortDirection>("input");
  const [newPortWidth, setNewPortWidth] = useState(16);
  const [bottomTab, setBottomTab] = useState<"rtl" | "diagnostics">("rtl");
  const [buildState, setBuildState] = useState<BuildState>("ready");
  const [artifacts, setArtifacts] = useState<Artifact[]>(() =>
    emitArtifacts(initialNodes, initialEdges),
  );
  const [selectedArtifact, setSelectedArtifact] = useState("top.sv");
  const [copied, setCopied] = useState(false);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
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
      setEdges((current) =>
        addEdge(
          {
            ...connection,
            id: "edge_" + Date.now(),
            animated: true,
            style: edgeStyle,
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: "#8da6ff",
            },
          },
          current,
        ),
      );
      setBuildState("ready");
    },
    [setEdges],
  );

  function addLibraryBlock(item: LibraryItem) {
    const suffix = Date.now().toString().slice(-5);
    const nextIndex = nodes.length;
    const node: DesignNode = {
      id: item.key + "_" + suffix,
      type: "rtlBlock",
      position: {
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

  function updateSelectedData(patch: Partial<BlockData>) {
    if (!selectedNodeId) return;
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
    requestAnimationFrame(() => updateNodeInternals(selectedNode.id));
  }

  function addPort() {
    if (!selectedNode || !newPortName.trim()) return;
    const port: PortDefinition = {
      id: toSvIdentifier(newPortName, "port") + "_" + Date.now().toString().slice(-4),
      name: toSvIdentifier(newPortName, "new_port"),
      direction: newPortDirection,
      width: Math.max(1, Math.min(1024, Number(newPortWidth) || 1)),
      required: true,
      role: "data",
    };
    updateSelectedData({ ports: [...selectedNode.data.ports, port] });
    setNewPortName("new_port");
    requestAnimationFrame(() => updateNodeInternals(selectedNode.id));
  }

  function removeSelectedNode() {
    if (!selectedNode) return;
    setNodes((current) => current.filter((node) => node.id !== selectedNode.id));
    setEdges((current) =>
      current.filter(
        (edge) =>
          edge.source !== selectedNode.id && edge.target !== selectedNode.id,
      ),
    );
    setSelectedNodeId("");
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
    setNodes(cloneNodes(initialNodes));
    setEdges(cloneEdges(initialEdges));
    setSelectedNodeId("acc0");
    setArtifacts(emitArtifacts(initialNodes, initialEdges));
    setSelectedArtifact("top.sv");
    setBuildState("ready");
  }

  async function copyArtifact() {
    if (!activeArtifact) return;
    await navigator.clipboard.writeText(activeArtifact.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }

  const filteredLibrary = libraryItems.filter((item) =>
    (item.label + " " + item.summary + " " + item.category)
      .toLowerCase()
      .includes(libraryQuery.toLowerCase()),
  );
  const categories = ["I/O", "Logic", "Storage", "AI"];

  return (
    <main className="studio-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark">
            <Cable size={20} strokeWidth={2.2} />
          </div>
          <div className="brand-copy">
            <strong>RTL Forge</strong>
            <span>Typed diagrams to SystemVerilog</span>
          </div>
          <span className="prototype-pill">PROTOTYPE</span>
        </div>

        <div className="design-title">
          <span>Projects</span>
          <ChevronDown size={14} />
          <strong>stream_accumulator</strong>
          <span className="save-state">
            <Check size={12} /> 로컬 저장됨
          </span>
        </div>

        <div className="top-actions">
          <button className="icon-button" onClick={resetDesign} aria-label="예제 설계 초기화">
            <RefreshCcw size={16} />
          </button>
          <button
            className="secondary-button"
            onClick={() =>
              downloadText(
                "stream_accumulator.design.json",
                JSON.stringify(buildIr(nodes, edges), null, 2),
              )
            }
          >
            <Download size={15} /> IR 내보내기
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
                          className="library-item"
                          key={item.key}
                          onClick={() => addLibraryBlock(item)}
                        >
                          <span
                            className="library-icon"
                            style={{ color: item.data.accent }}
                          >
                            <Icon size={17} />
                          </span>
                          <span>
                            <strong>{item.label}</strong>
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
              <span>방향과 bit width가 맞는 포트만 연결됩니다.</span>
            </div>
          </div>
        </aside>

        <section className="center-workspace">
          <div className="canvas-toolbar">
            <div className="canvas-breadcrumb">
              <Box size={15} />
              <span>system_top</span>
              <span>/</span>
              <strong>architecture</strong>
            </div>
            <div className="canvas-stats">
              <span>{nodes.length} blocks</span>
              <span className="stat-dot" />
              <span>{edges.length} nets</span>
              <span
                className={
                  "graph-status " + (errorCount ? "graph-status-error" : "")
                }
              >
                {errorCount ? (
                  <CircleAlert size={13} />
                ) : (
                  <CircleCheck size={13} />
                )}
                {errorCount ? errorCount + " errors" : "Graph valid"}
              </span>
            </div>
          </div>

          <div className="flow-canvas">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              isValidConnection={isValidConnection}
              onNodeClick={(_, node) => setSelectedNodeId(node.id)}
              onPaneClick={() => setSelectedNodeId("")}
              fitView
              fitViewOptions={{ padding: 0.18 }}
              minZoom={0.35}
              maxZoom={1.8}
              defaultEdgeOptions={{
                animated: true,
                style: edgeStyle,
                markerEnd: {
                  type: MarkerType.ArrowClosed,
                  color: "#8da6ff",
                },
              }}
              deleteKeyCode={["Backspace", "Delete"]}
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
            <div className="canvas-hint">
              <Cable size={14} />
              포트에서 드래그하여 연결
            </div>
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
                  <span>{selectedNode.data.libraryKey}</span>
                </div>
                <button onClick={removeSelectedNode} aria-label="블록 삭제">
                  <Trash2 size={15} />
                </button>
              </div>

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
                  <span>BEHAVIOR CONTRACT</span>
                  <Minus size={13} />
                </div>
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
        <button
          onClick={() => {
            const bundle = artifacts
              .map(
                (artifact) =>
                  "// ===== rtl/" +
                  artifact.name +
                  " =====\n" +
                  artifact.code,
              )
              .join("\n\n");
            downloadText("rtl-forge-output.sv", bundle);
          }}
        >
          <Download size={12} /> 전체 RTL 저장
        </button>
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
