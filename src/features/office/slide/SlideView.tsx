import React from "react";
import { SLIDE_HEIGHT, SLIDE_WIDTH, fontStack, tableRowHeight, TABLE_PAD, type Slide, type SlideElement } from "./slideModel";

/** Render statis satu slide (960×540 unit) tanpa interaksi — dipakai mode tampil. `anim` mengatur visibilitas/animasi per elemen. */
export const SlideView: React.FC<{
  slide: Slide;
  anim?: (el: SlideElement) => { hidden?: boolean; style?: React.CSSProperties };
  className?: string;
  style?: React.CSSProperties;
}> = ({ slide, anim, className, style }) => (
  <div className={className} style={{ position: "relative", width: SLIDE_WIDTH, height: SLIDE_HEIGHT, background: slide.background, overflow: "hidden", ...style }}>
    {slide.elements.map((el) => {
      const a = anim?.(el);
      const box: React.CSSProperties = { position: "absolute", left: el.x, top: el.y, width: el.width, height: el.height, visibility: a?.hidden ? "hidden" : "visible", ...a?.style };
      if (el.kind === "text") {
        return (
          <div key={el.id} style={{ ...box, fontSize: el.fontSize, fontWeight: el.bold ? 700 : 400, fontStyle: el.italic ? "italic" : "normal", textAlign: el.align ?? "left", color: el.color, fontFamily: fontStack(el.fontFamily), textDecoration: el.underline ? "underline" : "none", lineHeight: 1.3, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
            {el.text}
          </div>
        );
      }
      if (el.kind === "shape") {
        if (el.shape === "line")
          return (
            <svg key={el.id} width={el.width} height={el.height} style={{ ...box, overflow: "visible" }}>
              <line x1={0} y1={0} x2={el.width} y2={el.height} stroke={el.fill} strokeWidth={el.strokeWidth || 4} />
            </svg>
          );
        return <div key={el.id} style={{ ...box, background: el.fill, borderRadius: el.shape === "ellipse" ? "50%" : undefined, border: el.strokeWidth ? `${el.strokeWidth}px solid ${el.stroke}` : undefined, boxSizing: "border-box" }} />;
      }
      if (el.kind === "image") return <img key={el.id} src={el.src} alt="" draggable={false} style={{ ...box, objectFit: "contain" }} />;
      const rh = tableRowHeight(el.fontSize);
      return (
        <div key={el.id} style={box}>
          <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: el.fontSize, fontFamily: fontStack(el.fontFamily) }}>
            <tbody>
              {el.rows.map((row, r) => (
                <tr key={r} style={{ height: rh }}>
                  {row.map((cell, c) => {
                    const head = el.header && r === 0;
                    return (
                      <td key={c} style={{ border: `1px solid ${el.borderColor}`, padding: `0 ${TABLE_PAD}px`, height: rh, background: head ? el.headerBg : el.zebra && r % 2 === 0 ? "#f1f5f9" : "#ffffff", color: head ? el.headerColor : el.color, fontWeight: head ? 700 : 400, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", boxSizing: "border-box" }}>
                        {cell}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    })}
  </div>
);
