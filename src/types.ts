/**
 * Type definitions of the state and messages used for communication
 * between the scripts on the extension host and that in the webview.
 * This file is imported by scripts in both environments.
 */

import type { Template } from 'plotly.js';
// type Template = any;

export type GraphMode = 'line-xy' | 'line-y' | 'heatmap-mesh-scan' | 'heatmap-grid' | 'heatmap-xyz' | 'contour-grid' | 'contour-xyz' ;

interface TableState {
    hidden: boolean;
}
export interface GraphState {
    mode: GraphMode;
    hidden: boolean;
    selections: [
        number | number[],
        number | number[],
        number | number[]
    ];
    logs: [boolean, boolean, boolean];
}
export interface State {
    template: Template | undefined;
    tableStates: TableState[];
    graphStates: GraphState[];
    sourceUri: string;
    language: string;
    mode: 'live' | 'locked' | 'editor' | undefined; // undefined is only used as an initial value before the mode is set.
    enableMultipleSelection: boolean;
    enableRightAxis: boolean;
    scrollPosition: [number, number];
}

interface BaseMessage {
    type: string;
}

// type CallbackType = 'newPlot' | 'relayout' | 'react';

export type MessageToWebview =
    | SetModeMessage
    | ScrollPreviewMessage
    | SetTemplateMessage
    | UpdateLinePlotMessage
    | UpdateHeatmapGridMessage
    | UpdateHeatmapXyzMessage
    | UpdateContourPlotXyzMessage
    | UpdateContourPlotGridMessage
    | EnableMultipleSelectionMessage
    | EnableRightAxisMessage
    | EnableEditorScrollMessage
    | SetScrollBehaviorMessage
    | RestoreScrollMessage;

interface SetModeMessage extends BaseMessage {
    type: 'setMode';
    mode: 'live' | 'locked' | 'editor';
}
interface ScrollPreviewMessage extends BaseMessage {
    type: 'scrollPreview';
    elementId: string;
}
interface SetTemplateMessage extends BaseMessage {
    type: 'setTemplate';
    template: Template;
    callback: 'newPlot' | 'relayout';
}
interface BaseUpdatePlotMessage extends BaseMessage {
    type: 'updatePlot';
    plotType: 'line' | 'heatmap' | 'contour';
    graphNumber: number;
    action: 'newPlot' | 'react';
}
interface BaseUpdatePlotGridMessage extends BaseUpdatePlotMessage {
    plotType: 'heatmap' | 'contour';
    dataType: 'grid';
    transposed?: boolean;
    x?: {
        label: string;
        start: number;
        delta: number;
    };
    y?: {
        label: string;
        start: number;
        delta: number;
    };
    z: {
        label?: string;
        array: (number | null)[][];
    };
}
interface BaseUpdatePlotXyzMessage extends BaseUpdatePlotMessage {
    plotType: 'heatmap' | 'contour';
    dataType: 'xyz';
    x: {
        label: string;
        array: (number | null)[];
    };
    y: {
        label: string;
        array: (number | null)[];
    };
    z: {
        label?: string;
        array: (number | null)[];
    };
}
interface UpdateLinePlotMessage extends BaseUpdatePlotMessage {
    plotType: 'line';
    x?: {
        label: string;
        array: (number | null)[];
    };
    y1: {
        label: string;
        array: (number | null)[];
    }[];
    y2: {
        label: string;
        array: (number | null)[];
    }[];
}
interface UpdateHeatmapGridMessage extends BaseUpdatePlotGridMessage {
    plotType: 'heatmap';
}
interface UpdateHeatmapXyzMessage extends BaseUpdatePlotXyzMessage {
    plotType: 'heatmap';
}
interface UpdateContourPlotXyzMessage extends BaseUpdatePlotXyzMessage {
    plotType: 'contour';
}
interface UpdateContourPlotGridMessage extends BaseUpdatePlotGridMessage {
    plotType: 'contour';
}
interface EnableMultipleSelectionMessage extends BaseMessage {
    type: 'enableMultipleSelection';
    flag: boolean;
}
interface EnableRightAxisMessage extends BaseMessage {
    type: 'enableRightAxis';
    flag: boolean;
}
interface EnableEditorScrollMessage extends BaseMessage {
    type: 'enableEditorScroll';
    flag: boolean;
}
interface SetScrollBehaviorMessage extends BaseMessage {
    type: 'setScrollBehavior';
    value: 'auto' | 'smooth';
}
interface RestoreScrollMessage extends BaseMessage {
    type: 'restoreScroll';
    delay: boolean;
}

export type MessageFromWebview =
    | ScrollEditorMessage
    | RequestLineDataMessage
    | RequestHeatmapMeshScanDataMessage
    | RequestHeatmapGridDataMessage
    | RequestHeatmapXyzDataMessage
    | RequestContourGridDataMessage
    | RequestContourXyzDataMessage
    | ContentLoadedMessage;

interface ScrollEditorMessage extends BaseMessage {
    type: 'scrollEditor';
    line: number;
}
interface BaseRequestDataMessage extends BaseMessage {
    type: 'requestData';
    plotType: 'line' | 'heatmap' | 'contour';
    graphNumber: number;
    callback: 'newPlot' | 'react';
}
interface RequestLineDataMessage extends BaseRequestDataMessage {
    plotType: 'line';
    selections: {
        x: number;
        y1: number[];
        y2: number[];
    };
}
interface RequestHeatmapMeshScanDataMessage extends BaseRequestDataMessage {
    plotType: 'heatmap';
    dataType: 'mesh-scan';
    selection: number;
}
interface RequestHeatmapGridDataMessage extends BaseRequestDataMessage {
    plotType: 'heatmap';
    dataType: 'grid';
}
interface RequestHeatmapXyzDataMessage extends BaseRequestDataMessage {
    plotType: 'heatmap';
    dataType: 'xyz';
    selections: {
        x: number;
        y: number;
        z: number;
    };
}
interface RequestContourGridDataMessage extends BaseRequestDataMessage {
    plotType: 'contour';
    dataType: 'grid';
}
interface RequestContourXyzDataMessage extends BaseRequestDataMessage {
    plotType: 'contour';
    dataType: 'xyz';
    selections: {
        x: number;
        y: number;
        z: number;
    };
}
interface ContentLoadedMessage extends BaseMessage {
    type: 'contentLoaded';
}
