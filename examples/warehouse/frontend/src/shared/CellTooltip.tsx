import { Tooltip } from 'antd';
import { useLayoutEffect, useRef, useState } from 'react';

/**
 * 只在单行文本真实溢出时提供全文提示和键盘焦点。
 */
export function CellTooltip({ text }: { text: string }) {
  const cell = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const element = cell.current!;
    /**
     * 列宽恢复后关闭旧浮层，再次缩窄也不会自动弹出。
     */
    function measure() {
      const overflow = element.scrollWidth > element.clientWidth;
      setClipped(overflow);
      if (!overflow) setOpen(false);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text]);

  return (
    <Tooltip
      title={<span className="cell-tooltip-text">{text}</span>}
      open={clipped && open}
      onOpenChange={(visible) => setOpen(clipped && visible)}
      trigger={['hover', 'focus']}
      mouseEnterDelay={0.25}
      destroyOnHidden
    >
      {/* 短文本不额外占用 Tab 停靠位置。 */}
      <span ref={cell} className="cell-text" tabIndex={clipped ? 0 : undefined}>
        {text}
      </span>
    </Tooltip>
  );
}
