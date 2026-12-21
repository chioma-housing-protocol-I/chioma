# Messaging

In-app 1:1 conversations between users, over REST plus socket.io.

## Data model (migration `1931500000000-RebuildMessagingSchema`)

| Table                | Purpose                                                          |
| -------------------- | ---------------------------------------------------------------- |
| `chat_rooms`         | A conversation (UUID id).                                        |
| `chat_participants`  | Membership; `user_id` is a FK to `users.id` (UUID).              |
| `chat_messages`      | Messages; `sender_id` → `users.id`, set NULL on erasure.         |
| `chat_message_reads` | Per-user read receipt: messages at or before `read_at` are read. |

The legacy tables (`chat_room`, `participant`, `message`, `message_read`)
stored user ids as integers derived from `parseInt(uuid)` and cannot be mapped
back to real users. They are left untouched for forensics and are no longer
read or written.

## Access rules

- Every REST route requires a JWT and acts as the authenticated user. No route
  accepts a user id for the caller.
- Every room route checks membership: unknown room → 404, not a member → 403.
- Participant payloads expose `id`, `firstName`, `lastName`, `role` and
  `avatarUrl` only, never email.

## REST (`/api/messaging`)

| Method | Path                      | Notes                                           |
| ------ | ------------------------- | ----------------------------------------------- |
| GET    | `/rooms`                  | Conversations with `lastMessage`, `unreadCount` |
| POST   | `/rooms`                  | `{ participantId }`: opens or reuses a 1:1 room |
| GET    | `/rooms/:roomId/messages` | Oldest → newest; `page`, `limit`                |
| POST   | `/rooms/:roomId/messages` | `{ content }`: fallback when the socket is down |
| PATCH  | `/rooms/:roomId/read`     | Mark the room as read                           |
| GET    | `/unread`                 | `{ totalUnread, rooms[] }`                      |

## Socket.io (namespace `/messaging`)

Connect with `io(`${API_URL}/messaging`, { auth: { token } })`. The access
token is verified on the handshake and the user must be active.

| Client → server | Payload                          | Result                           |
| --------------- | -------------------------------- | -------------------------------- |
| `joinRoom`      | `{ roomId }`                     | Membership checked, then joined  |
| `leaveRoom`     | `{ roomId }`                     |                                  |
| `sendMessage`   | `{ roomId, content, clientId? }` | Ack `{ message }` or `{ error }` |
| `typing`        | `{ roomId, isTyping }`           | Relayed only after `joinRoom`    |
| `markRead`      | `{ roomId }`                     | Emits `readReceipt` to the room  |

Server → client: `message` (with `clientId` echoed to the sender), `typing`,
`readReceipt`, `session:expired`. New messages are delivered to every
participant's personal channel, so conversation lists update even when the
room is not open.
