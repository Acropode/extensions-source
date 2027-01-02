declare type AudioPreference = "sub" | "dub";
declare type Context = { config?: Record<string, string>; deadline?: string; server?: string; audio?: AudioPreference };
declare type Query = { q?: string; cursor?: string; limit: number };
declare type Ref = { providerId: string; type: string; nativeId: string };

declare type SearchResult = {
    id: string;
    title: string;
    url?: string;
    subOrDub?: "sub" | "dub" | "both";
    synonyms?: string[];
    year?: number;
    image?: string;
    imageHeaders?: Record<string, string>;
};

declare type Installment = {
    id: string;
    url: string;
    title?: string;
    number?: number;
    chapter?: string;
    index?: number;
    scanlator?: string;
    language?: string;
    updatedAt?: string;
    audio?: string[];
};

declare type SourceRecord = { ref: Ref; name: string; extra?: { image?: string; synonyms?: string[]; url?: string; subOrDub?: "sub" | "dub" | "both" } };
declare type SourceRecords = { items: SourceRecord[]; nextCursor: string; state: string };

declare type SourceInstallment = {
    ref: Ref;
    number?: number;
    name?: string;
    language?: string;
    scanlator?: string;
    extra?: { url?: string; chapter?: string; index?: number; updatedAt?: string };
};
declare type SourceListResult = { installments: SourceInstallment[]; choices: Record<string, { id: string; label: string }[]> };

declare type Handle = { url?: string; headers?: Record<string, string>; mediaType?: string; expiresAt?: string };
declare type Source = {
    id: string;
    origin: "artifact" | "hls" | "http" | "pages" | "text";
    capabilities: string[];
    expiresAt?: string;
    tracks: { id: string; kind: string; language: string; label?: string }[];
    ranges: unknown[];
    choices?: Record<string, string>;
    pages?: { id: string; name: string }[];
    handle?: Handle;
};
declare type SourcePage = { items: Source[]; state: string };
declare type SourceResolveInput = { ref: Ref; sourceId: string; pageId?: string };

declare type CayeSource = {
    search(context: Context, query: Query): Promise<SourceRecords>;
    read(context: Context, ref: Ref): Promise<SourceRecord>;
    list(context: Context, ref: Ref): Promise<SourceListResult>;
    find(context: Context, ref: Ref): Promise<SourcePage>;
    resolve(context: Context, input: SourceResolveInput): Promise<Source>;
};

declare type SelectionMatcher = string | ((index: number, element: Selection) => boolean);

declare type Selection = {
    find(selector: string): Selection;
    filter(matcher: SelectionMatcher): Selection;
    not(matcher: SelectionMatcher): Selection;
    is(matcher: SelectionMatcher): boolean;
    has(selector: string): Selection;
    first(): Selection;
    last(): Selection;
    end(): Selection;
    eq(index: number): Selection;
    slice(start: number, end?: number): Selection;
    length(): number;
    each(callback: (index: number, element: Selection) => void): Selection;
    map<T>(callback: (index: number, element: Selection) => T): T[];
    toArray(): Selection[];
    text(): string;
    html(): string | null;
    attr(name: string): string | undefined;
    attrs(): { [key: string]: string };
    data(name?: string): string | { [key: string]: string } | undefined;
    contents(): Selection;
    children(selector?: string): Selection;
    closest(selector?: string): Selection;
    next(selector?: string): Selection;
    nextAll(selector?: string): Selection;
    parent(selector?: string): Selection;
    parents(selector?: string): Selection;
    prev(selector?: string): Selection;
    prevAll(selector?: string): Selection;
    siblings(selector?: string): Selection;
    nextUntil(selector: string): Selection;
    parentsUntil(selector: string): Selection;
    prevUntil(selector: string): Selection;
};

declare type HTTPInput = { url: string; method?: string; headers?: Record<string, string>; body?: string; mode?: "handle"; noCloudflareBypass?: boolean };
declare type HTTPOutput = { status: number; headers?: Record<string, string>; cookies?: Record<string, string>; url?: string; body?: string; handle?: Handle };

declare type Delivery = {
    capability: "video" | "pages" | "text";
    type: "video" | "manga" | "novel";
    installmentType: "video" | "chapter";
    find(context: Context, ref: Ref): Promise<SourcePage>;
    resolve(context: Context, input: SourceResolveInput): Promise<Source>;
    choices?(installments: Installment[]): SourceListResult["choices"];
    chapterPages?(id: string): Promise<ChapterPage[]>;
};

declare type ProviderSource = Pick<CayeSource, "search" | "list"> & { readonly delivery: Delivery };

declare const caye: {
    register(id: string, provider: { source: CayeSource }): void;
    http(input: HTTPInput): Promise<HTTPOutput>;
    html: { parse(source: string): Selection; escape(text: string): string; unescape(text: string): string };
    cache: {
        get(input: { key: string }): Promise<{ kind: string; text: string } | undefined>;
        set(input: { key: string; value: { kind: "text"; text: string }; ttlSeconds?: number }): Promise<unknown>;
    };
    sleep(milliseconds: number): Promise<void>;
    asset(path: string): Promise<Handle>;
    stage(input: { id?: string; data?: string; mediaType?: string; final?: boolean }): Promise<{ id: string; handle?: Handle }>;
    encoding: {
        base64: { encode(data: Uint8Array): string; decode(text: string): Uint8Array };
        utf8: { decode(data: Uint8Array): string };
    };
    crypto: {
        decrypt(options: { algorithm: "aes-gcm"; key: Uint8Array; nonce: Uint8Array; aad: string; data: Uint8Array }): Uint8Array;
    };
};
