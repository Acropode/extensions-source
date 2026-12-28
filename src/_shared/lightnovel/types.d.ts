declare type NovelResult = { id: string; title: string };

declare type NovelChapter = { id: string; url: string; title: string; number: number };

declare type RemovableSelection = Selection & { remove(): Selection };
