'use strict';
/**
 * OpenAI 兼容接口的流式对话客户端（在主进程调用，不受浏览器 CORS 限制）
 * 兼容：DeepSeek / Kimi(Moonshot) / 智谱 GLM / OpenAI / Ollama 本地 等
 */

async function chatStream({ baseUrl, apiKey, model, messages, temperature, signal, onDelta }) {
  const url = String(baseUrl || '').replace(/\/+$/, '') + '/chat/completions';
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + (apiKey || ''),
      },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        ...(temperature != null ? { temperature } : {}),
      }),
      signal,
    });
  } catch (e) {
    if (e && (e.name === 'AbortError' || e.code === 'ABORT_ERR')) { const err = new Error('已停止'); err.aborted = true; throw err; }
    throw new Error('网络连接失败，请检查接口地址与网络');
  }

  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 180); } catch (_) {}
    const msg =
      res.status === 401 ? 'API Key 无效或已过期' :
      res.status === 402 ? '账户余额不足' :
      res.status === 429 ? '请求太频繁或配额用尽' :
      res.status === 404 ? `接口地址或模型名不存在（当前模型名：${model}，请核对 Base URL 与模型名；Ollama 可在终端运行 ollama list 查看已装模型）` :
      '接口返回错误 ' + res.status;
    throw new Error(msg + (detail ? '（' + detail + '）' : ''));
  }
  if (!res.body) throw new Error('接口未返回流式数据');

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buf = '';
  let full = '';

  while (true) {
    let chunk;
    try {
      chunk = await reader.read();
    } catch (e) {
      if (e && (e.name === 'AbortError' || e.code === 'ABORT_ERR')) { const err = new Error('已停止'); err.aborted = true; throw err; }
      if (full) return full; // 已有部分内容则保留
      throw new Error('连接中断，请重试');
    }
    const { done, value } = chunk;
    if (done) break;
    buf += decoder.decode(value, { stream: true });

    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).replace(/\r$/, '');
      buf = buf.slice(nl + 1);
      if (!line || !line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return full;
      let obj;
      try { obj = JSON.parse(data); } catch (_) { continue; }
      if (obj.error) {
        throw new Error(obj.error.message || '模型服务返回错误');
      }
      const delta = obj.choices && obj.choices[0] && obj.choices[0].delta;
      if (delta && typeof delta.content === 'string' && delta.content) {
        full += delta.content;
        if (onDelta) onDelta(delta.content);
      }
    }
  }
  return full;
}

module.exports = { chatStream };
