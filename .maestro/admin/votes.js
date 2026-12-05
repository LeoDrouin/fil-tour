// Friends vote on the newest poll, as they would from the link (the tour can't
// open a second phone): two for the second reply, one for the first.
http.post('http://localhost:8787/__mock/set', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'membre@fil.test', pollVotes: { 'ami-a': 1, 'ami-b': 1, 'ami-c': 0 } }),
});
