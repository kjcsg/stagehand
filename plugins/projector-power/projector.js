// How a projector is spoken to. Two published ways in:
// - PJLink class 1, which most makes of projector have (pjlink.jbmia.or.jp/english), TCP port 4352.
// - Optoma's text commands over Telnet, TCP port 23, from the RS232 and Telnet pages of its user manuals, such as
//   optoma.co.uk/uploads/manuals/W501-M-en-GB.pdf. The manuals ask for more than 200 ms between commands.
// Some projectors answer PJLink in small letters, so no answer is read by its case.
const PORT = { pjlink: 4352, optoma: 23 }, WAIT = 5000;
const PJ_ERRORS = {
  ERR1: "it doesn't know that command", ERR2: "it can't do that", ERR4: 'it says something is wrong with it',
  ERR3: "it can't do that just now. It may still be warming up or cooling down",
};
const PJ_POWER = { 0: 'off', 1: 'on', 2: 'cooling', 3: 'warming' };

/** Connects, does `f` and always hangs up. */
async function call(stagehand, p, f) {
  let line;
  try { line = await stagehand.connect({ host: p.host, port: p.port || PORT[p.kind], timeout: WAIT }); } catch { throw Object.assign(new Error("it can't be reached"), { gone: true }); }
  try { return await f(line); } finally { line.close(); }
}
const answer = async (line, until) => { try { return await line.read({ until, timeout: WAIT }); } catch { throw new Error("it didn't answer"); } };

/** `body` is "?" to ask, "1" for on and "0" for off. */
function pjlink(stagehand, p, body) {
  return call(stagehand, p, async line => {
    const greeting = /PJLINK ([01])(?:\s+(\w+))?/i.exec(await answer(line, '\r'));
    if (!greeting) throw new Error("it doesn't speak PJLink");
    let key = '';
    if (greeting[1] === '1') {
      if (!p.password) throw new Error("it asks for its PJLink password. Add it in the plugin's settings");
      key = await stagehand.hash('md5', greeting[2] + p.password);
    }
    line.send(`${key}%1POWR ${body}\r`);
    const said = (await answer(line, '\r')).trim();
    if (/^PJLINK ERRA/i.test(said)) throw new Error("it didn't accept the PJLink password");
    const r = /^%1POWR=(.+)$/i.exec(said)?.[1].trim().toUpperCase();
    if (r === undefined) throw new Error(`it answered "${said.slice(0, 40)}"`);
    if (PJ_ERRORS[r]) throw Object.assign(new Error(PJ_ERRORS[r]), { later: r === 'ERR3' });
    return r;
  });
}

/** Reads until `want` is heard. The prompt and answers come with no fixed end, so it looks at all that has come. */
function optoma(stagehand, p, command, want) {
  return call(stagehand, p, line => new Promise((ok, no) => {
    let all = '';
    const t = setTimeout(() => no(new Error("it didn't answer")), WAIT), end = (f, x) => { clearTimeout(t); f(x); };
    line.onClose = () => end(no, new Error('it closed the connection'));
    line.onData = text => {
      all += text;
      // Some send the command back first.
      const said = all.replaceAll(command, ' '), hit = want.exec(said);
      if (hit) end(ok, hit[1]); else if (/(^|[\s>])F(?=\s|$)/.test(said)) end(no, Object.assign(new Error("it didn't accept that. It may still be warming up or cooling down"), { later: true }));
    };
    line.send(command + '\r');
  }));
}

/** "on", "off", "warming" or "cooling". An Optoma command line only says on or off. */
export async function askPower(stagehand, p) {
  if (p.kind === 'optoma') return (await optoma(stagehand, p, '~00124 1', /\bOK\s*([01])(?=\s|$)/i)) === '1' ? 'on' : 'off';
  const r = await pjlink(stagehand, p, '?');
  if (!PJ_POWER[r]) throw new Error(`it answered "${r.slice(0, 40)}"`);
  return PJ_POWER[r];
}
export async function setPower(stagehand, p, on) {
  // It may say that it is starting or stopping in place of the plain yes.
  if (p.kind === 'optoma') return void (await optoma(stagehand, p, on ? '~0000 1' : '~0000 0', on ? /(?:^|[\s>])(P|INFO1)(?=\s|$)/ : /(?:^|[\s>])(P|INFO2)(?=\s|$)/));
  const r = await pjlink(stagehand, p, on ? '1' : '0');
  if (r !== 'OK') throw new Error(`it answered "${r.slice(0, 40)}"`);
}
