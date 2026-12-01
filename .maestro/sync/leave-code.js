// Leaves the recovery code just copied for the computer (stand-in server, tests only).
http.post('http://localhost:8787/__mock/note', { body: JSON.stringify({ text: maestro.copiedText }) });
