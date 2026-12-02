import type { IncomingMessage, ServerResponse } from "http";
export interface EdgeTTSParams {
    text: string;
    voice?: string;
    pitch?: string;
    rate?: number;
}
export declare function synthesizeEdgeTTSBuffer(params: EdgeTTSParams): Promise<Buffer>;
export declare function handleTTSHttpRequest(req: IncomingMessage, res: ServerResponse): Promise<void>;
export default function handler(req: IncomingMessage, res: ServerResponse): Promise<void>;
