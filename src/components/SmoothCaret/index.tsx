import {useEffect, useRef} from 'react';
import type {CaretStyle, SmoothCaretProps} from '../../types/editorTypes';
import styles from './styles.module.css';

const IDLE_RESUME_MS = 900;

const SHAPE_CLASS: Record<CaretStyle, string> = {
  line: styles.shapeLine,
  block: styles.shapeBlock,
  underline: styles.shapeUnderline,
  outline: styles.shapeOutline,
};

export default function SmoothCaret({editor, caretStyle}: SmoothCaretProps) {
  const caretRef = useRef<HTMLDivElement | null>(null);
  const idleTimer = useRef<number>(0);
  const firstPlace = useRef<boolean>(true);

  useEffect(() => {
    const caret = caretRef.current;
    if (!caret || !editor) return undefined;
    if (window.matchMedia('(pointer: coarse)').matches) return undefined;
    const wrap = caret.parentElement;
    if (!wrap) return undefined;
    wrap.setAttribute('data-smooth-caret', 'on');

    const hide = () => {
      window.clearTimeout(idleTimer.current);
      caret.classList.add(styles.caretHidden);
    };

    const place = (animate: boolean) => {
      const view = editor.view;
      const sel = editor.state.selection;
      if (!view.editable || !view.hasFocus() || !sel.empty) {
        hide();
        return;
      }
      let coords;
      try {
        coords = view.coordsAtPos(sel.from);
      } catch {
        hide();
        return;
      }
      const box = wrap.getBoundingClientRect();
      const height = Math.max(coords.bottom - coords.top, 8);
      caret.classList.add(styles.caretSolid);
      caret.classList.remove(styles.caretHidden);
      caret.style.transition = !animate || firstPlace.current || view.composing ? 'none' : '';
      caret.style.transform = `translate(${coords.left - box.left}px, ${coords.top - box.top}px)`;
      caret.style.height = `${height}px`;
      firstPlace.current = false;
      window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => {
        caret.classList.remove(styles.caretSolid);
      }, IDLE_RESUME_MS);
    };

    const onTransaction = () => place(true);
    const onFocus = () => place(false);
    const onSelectionChange = () => {
      if (editor.view.hasFocus()) place(true);
    };
    const onResize = () => place(false);

    editor.on('transaction', onTransaction);
    editor.on('focus', onFocus);
    editor.on('blur', hide);
    document.addEventListener('selectionchange', onSelectionChange);
    window.addEventListener('resize', onResize);
    place(false);

    return () => {
      window.clearTimeout(idleTimer.current);
      editor.off('transaction', onTransaction);
      editor.off('focus', onFocus);
      editor.off('blur', hide);
      document.removeEventListener('selectionchange', onSelectionChange);
      window.removeEventListener('resize', onResize);
      wrap.removeAttribute('data-smooth-caret');
    };
  }, [editor]);

  return (
    <div ref={caretRef} className={`${styles.caret} ${styles.caretHidden}`} aria-hidden="true">
      <div className={`${styles.shape} ${SHAPE_CLASS[caretStyle]}`} />
    </div>
  );
}
