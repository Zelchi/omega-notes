import Link from "@/shared/ui/link";
import { openUrl, isDesktopRuntime } from "@/shared/lib/desktop";
import { externalLinkUrl } from "@/shared/lib/external-links";
import { Show, type Component, type JSX } from "solid-js";

const ExternalLink: Component<{
    url: string;
    children: JSX.Element;
    class?: string;
    style?: JSX.CSSProperties;
    onOpen?: (url: string) => void;
}> = (props) => {
    const safeUrl = () => externalLinkUrl(props.url);
    const openExternally = (event: MouseEvent, target: string) => {
        if (!isDesktopRuntime()) return;
        event.preventDefault();
        if (props.onOpen) props.onOpen(target);
        else void openUrl(target).catch(console.error);
    };
    return <Show when={safeUrl()} fallback={<span class={props.class} style={props.style}>{props.children}</span>}>
        {(url) => <Link href={url()} class={props.class}
            style={props.style} target={isDesktopRuntime() ? undefined : "_blank"} rel="noopener noreferrer"
            onClick={(event) => openExternally(event, url())}
            onAuxClick={(event) => {
                if (!isDesktopRuntime()) return;
                event.preventDefault();
                if (event.button === 1) openExternally(event, url());
            }}>{props.children}</Link>}
    </Show>;
};

export default ExternalLink;
