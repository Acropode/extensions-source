import { WEBSITE } from "virtual:manifest";
import { encodeEntities } from "../../core/html";
import { absUrl } from "../../core/url";
import { textDelivery } from "../../lightnovel/source";
import { LibGroup } from ".";

type Attachment = {
    id?: string | null;
    name: string;
    url: string;
};

type TextNode = {
    type: string;
    text?: string;
    content?: TextNode[];
    attrs?: { src?: string; images?: { image: string | number }[] };
};

type TextResponse = {
    data?: {
        content?: string | TextNode | null;
        attachments?: Attachment[];
    };
};

const TAGS: Record<string, string> = {
    paragraph: "p",
    heading: "h2",
    orderedList: "ol",
    bulletList: "ul",
    listItem: "li",
    blockquote: "blockquote",
    italic: "i",
    bold: "b",
    underline: "u",
};

function imageUrls({ attrs }: TextNode, attachments: Attachment[]): string[] {
    if (!attrs?.images?.length) return attrs?.src ? [attrs.src] : [];

    return attrs.images.flatMap(({ image }) => {
        const file = attachments.find(({ id, name }) => name == image || id == image);

        return file ? [file.url] : [];
    });
}

function toHtml(node: TextNode, attachments: Attachment[]): string {
    if (node.type === "text") return encodeEntities(node.text ?? "");
    if (node.type === "hardBreak") return "<br>";
    if (node.type === "horizontalRule") return "<hr>";
    if (node.type === "image") {
        return imageUrls(node, attachments)
            .map((url) => `<img src="${encodeEntities(absUrl(url, WEBSITE))}">`)
            .join("");
    }

    const children = (node.content ?? []).map((child) => toHtml(child, attachments)).join("");
    const tag = TAGS[node.type];

    return tag ? `<${tag}>${children || "<br>"}</${tag}>` : children;
}

export abstract class LibGroupNovel extends LibGroup {
    readonly delivery = textDelivery((id) => this.findChapterText(id));

    private async findChapterText(id: string): Promise<string> {
        const json = await this.fetchApi<TextResponse>(`${this.apiUrl}/api/manga/${id}`);
        const content = json?.data?.content;
        if (!content || typeof content === "string") return content || "";

        return toHtml(content, json?.data?.attachments ?? []);
    }
}
