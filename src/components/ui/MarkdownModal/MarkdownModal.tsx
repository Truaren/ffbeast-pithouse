import "./style.scss";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { Button } from "@/components/ui/Button/Button";

interface MarkdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  markdownContent: string;
}

export const MarkdownModal = ({
  isOpen,
  onClose,
  title = "Documentation",
  markdownContent,
}: MarkdownModalProps) => {
  if (!isOpen) return null;

  return (
    <div className="md_modal_overlay" onClick={onClose}>
      <div className="md_modal" onClick={(e) => e.stopPropagation()}>
        <div className="md_modal_header">
          <h2>{title}</h2>
          <Button
            variant="ghost"
            title="Close"
            onClick={onClose}
            icon="fi fi-rr-cross"
          />
        </div>
        <div className="md_modal_content">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {markdownContent}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  );
};
