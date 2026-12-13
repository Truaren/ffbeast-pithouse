import "./style.scss";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { Button } from "@/components/ui/Button/Button";
import { native } from "@/native";
import { useUpdateStore } from "@/stores/updateStore";

const megabytes = (bytes: number) => (bytes / 1_048_576).toFixed(1);

export const UpdateModal = () => {
  const { updateAvailable, isModalOpen, install, setModalOpen, installUpdate } =
    useUpdateStore();

  if (!updateAvailable || !isModalOpen) return null;
  const release = updateAvailable;
  const busy = install.step === "downloading" || install.step === "installing";
  const canInstall = release.zip !== null && release.cannotInstall === null;

  return (
    <div className="update_modal_overlay">
      <div
        className="update_modal_content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update_modal_title"
      >
        <div className="update_modal_header">
          <h2 id="update_modal_title">
            Version {release.version.replace(/^v/, "")}
            {release.prerelease ? " (Preview)" : ""} is available
          </h2>
          {!busy && (
            <Button
              variant="secondary"
              className="close_btn"
              aria-label="Close"
              onClick={() => setModalOpen(false)}
            >
              <i className="icon fi fi-rr-cross" />
            </Button>
          )}
        </div>

        <div className="update_modal_body">
          <p className="update_subtitle">
            You have {__APP_VERSION__}.{" "}
            {canInstall
              ? "The update is downloaded and installed here, then the app starts again. Profiles and settings stay."
              : (release.cannotInstall ??
                "This release has to be installed by hand.")}
          </p>
          <div className="update_changelog">
            <h3>What is new</h3>
            <div className="update_notes">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {release.notes || "No release notes provided."}
              </ReactMarkdown>
            </div>
          </div>
        </div>

        {install.step === "downloading" && (
          <div className="update_progress" aria-live="polite">
            <progress
              max={install.total || 1}
              value={install.received}
              aria-label="Download"
            />
            <span>
              Downloading {megabytes(install.received)} of{" "}
              {megabytes(install.total)} MB
            </span>
          </div>
        )}
        {install.step === "installing" && (
          <div className="update_progress" aria-live="polite">
            <progress aria-label="Installing" />
            <span>Installing, the app restarts in a moment...</span>
          </div>
        )}
        {install.step === "failed" && (
          <p className="update_error" role="alert">
            {install.error}. Try again or download it from the release page.
          </p>
        )}

        <div className="update_modal_footer">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void native.openUrl(release.url)}
          >
            Release page
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => setModalOpen(false)}
          >
            Later
          </Button>
          {canInstall && (
            <Button disabled={busy} onClick={() => void installUpdate()}>
              {install.step === "failed" ? "Try again" : "Update now"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
