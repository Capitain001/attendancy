// (alias) getChannels(orgId: string): Promise<{
//     id: string;
//     createdAt: Date;
//     name: string | null;
//     type: ChannelType;
//     isPrivate: boolean;
//     classId: string | null;
//     groupId: string | null;
// }[]>

import { GetChannelsDto } from "@attendancy/types";

export const mockGetChannels:GetChannelsDto =[
    {
    id: "string",
    createdAt: new(Date),
    name: "mock-channel-1",
    type: "GROUP",
    isPrivate: false,
    classId:"string",
    groupId: "string",
    }
]
