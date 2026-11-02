import { GripVertical } from "lucide-react";

// Visible split-pane style divider between the chat area and the right
// panel. Uses Pointer Events (not just mouse events) so dragging also
// works with touch/pen input, e.g. on a tablet in landscape mode.
// Only rendered at lg+ — below that the panel is an overlay drawer,
// where resizing doesn't apply.
export default function ResizeHandle({ onPointerDown }) {
    return (
        <div
            onPointerDown={onPointerDown}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize details panel"
            title="Drag to resize"
            className="group relative hidden w-2.5 flex-shrink-0 cursor-col-resize touch-none select-none lg:flex lg:items-center lg:justify-center"
        >
            {/* thin vertical line, the actual visual divider */}
            <div className="h-full w-px bg-slate-200 transition-colors group-hover:bg-brand-400 group-active:bg-brand-500" />

            {/* grip pill that sits on top of the line, like common split-pane UIs */}
            <div className="absolute flex h-10 w-4 items-center justify-center rounded-full border border-slate-200 bg-surface text-slate-400 shadow-sm transition-colors group-hover:border-brand-300 group-hover:text-brand-600 group-active:border-brand-400 group-active:text-brand-700">
                <GripVertical size={12} />
            </div>
        </div>
    );
}