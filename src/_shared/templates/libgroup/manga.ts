import { WEBSITE } from "virtual:manifest";
import { memoizeAsync } from "../../core/cache";
import { pagesDelivery } from "../../manga/source";
import { LibGroup } from ".";

type PagesResponse = {
    data?: {
        pages?: { slug: number; url: string }[];
    };
};

type ImageServer = {
    id: string;
    url: string;
    site_ids: number[];
};

type ConstantsResponse = {
    data?: { imageServers?: ImageServer[] };
};

const IMAGE_API_URL = "https://api.cdnlibs.org";
const IMAGE_SERVER_TTL_MS = 60 * 60 * 1000;

export abstract class LibGroupManga extends LibGroup {
    readonly delivery = pagesDelivery((id) => this.findChapterPages(id));

    private readonly getImgUrl = memoizeAsync(() => this.loadImgUrl(), { name: "image-server", ttl: IMAGE_SERVER_TTL_MS });

    private async findChapterPages(id: string): Promise<ChapterPage[]> {
        const [json, server] = await Promise.all([this.fetchApi<PagesResponse>(`${this.apiUrl}/api/manga/${id}`), this.getImgUrl()]);
        const pages = json?.data?.pages;
        if (!pages || !server) return [];

        return [...pages]
            .sort((a, b) => a.slug - b.slug)
            .map((page, index) => ({
                url: `${server}${page.url}`,
                index,
                headers: { Referer: `${WEBSITE}/` },
            }));
    }

    private async loadImgUrl(): Promise<string | null> {
        const json = await this.fetchApi<ConstantsResponse>(`${IMAGE_API_URL}/api/constants?fields[]=imageServers`);
        const servers = json?.data?.imageServers?.filter((server) => server.site_ids.includes(this.siteId)) ?? [];
        const server = servers.find((candidate) => candidate.id === "compress") ?? servers[0];

        return server?.url || null;
    }
}
