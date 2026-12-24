// The bundled Hasura factory imports apollo-link-ws even when the example
// supplies its own Apollo link. Map its optional WebSocket transport to the
// maintained graphql-transport-ws protocol and retain lazy auth and retries.
import { GraphQLWsLink } from '@apollo/client/link/subscriptions';
import { createClient } from 'graphql-ws';

export class WebSocketLink extends GraphQLWsLink {
  constructor({ uri, options, webSocketImpl }) {
    const { lazy, reconnect, connectionParams } = options;
    super(
      createClient({
        url: uri,
        lazy,
        connectionParams,
        webSocketImpl,
        retryAttempts: reconnect ? Infinity : 0,
      })
    );
  }
}
