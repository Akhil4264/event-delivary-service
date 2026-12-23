const sseClients = new Set();

function addSseClient(response) {
  sseClients.add(response);
}

function removeSseClient(response) {
  sseClients.delete(response);
}

module.exports = { sseClients, addSseClient, removeSseClient };
