// Shows each question with every model's answer side by side.
// Data comes from ../results/results.js (written by `npm.cmd start`).

(function () {
  "use strict";

  var results = Array.isArray(window.RESULTS) ? window.RESULTS : [];
  var thread = document.getElementById("thread");
  var list = document.getElementById("question-list");
  var composer = document.getElementById("composer");
  var input = document.getElementById("question-input");
  var sendBtn = document.getElementById("send");
  var status = document.getElementById("composer-status");

  // ---------- small, safe markdown renderer ----------
  // All text is escaped first, so nothing a model writes can run as HTML or script.

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function inline(s) {
    var t = esc(s);
    t = t.replace(/&lt;br\s*\/?&gt;/gi, "<br>"); // models sometimes use <br> inside tables
    t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
    t = t.replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>");
    t = t.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, "$1<em>$2</em>");
    return t;
  }

  var RE_HEADING = /^(#{1,6})\s+(.*)$/;
  var RE_HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
  var RE_FENCE = /^\s*```/;
  var RE_LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
  var RE_QUOTE = /^\s*>\s?(.*)$/;
  var RE_TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

  function splitRow(line) {
    var t = line.trim();
    if (t.charAt(0) === "|") t = t.slice(1);
    if (t.charAt(t.length - 1) === "|") t = t.slice(0, -1);
    return t.split("|").map(function (c) { return c.trim(); });
  }

  function isTableStart(lines, i) {
    return lines[i].indexOf("|") !== -1 && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1]) &&
      lines[i + 1].indexOf("-") !== -1;
  }

  function isBlockStart(lines, i) {
    var l = lines[i];
    return RE_HEADING.test(l) || RE_HR.test(l) || RE_FENCE.test(l) || RE_LIST.test(l) ||
      RE_QUOTE.test(l) || isTableStart(lines, i);
  }

  function renderList(items) {
    // items: [{indent, ordered, text}]. Builds nested lists from indentation.
    var html = "";
    var stack = []; // each: {indent, tag}
    items.forEach(function (it) {
      while (stack.length && it.indent < stack[stack.length - 1].indent) {
        html += "</li></" + stack.pop().tag + ">";
      }
      var top = stack[stack.length - 1];
      if (!top || it.indent > top.indent) {
        var tag = it.ordered ? "ol" : "ul";
        stack.push({ indent: it.indent, tag: tag });
        html += "<" + tag + "><li>" + inline(it.text);
      } else {
        html += "</li><li>" + inline(it.text);
      }
    });
    while (stack.length) html += "</li></" + stack.pop().tag + ">";
    return html;
  }

  function renderMarkdown(text) {
    var lines = String(text).replace(/\r\n?/g, "\n").split("\n");
    var out = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];

      if (/^\s*$/.test(line)) { i++; continue; }

      if (RE_FENCE.test(line)) {
        var code = [];
        i++;
        while (i < lines.length && !RE_FENCE.test(lines[i])) { code.push(lines[i]); i++; }
        i++;
        out.push("<pre><code>" + esc(code.join("\n")) + "</code></pre>");
        continue;
      }

      var h = RE_HEADING.exec(line);
      if (h) {
        var level = Math.min(h[1].length + 2, 6);
        out.push("<h" + level + ">" + inline(h[2]) + "</h" + level + ">");
        i++;
        continue;
      }

      if (RE_HR.test(line)) { out.push("<hr>"); i++; continue; }

      if (isTableStart(lines, i)) {
        var head = splitRow(lines[i]);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf("|") !== -1 && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        var t = '<div class="table-wrap"><table><thead><tr>';
        head.forEach(function (c) { t += "<th>" + inline(c) + "</th>"; });
        t += "</tr></thead><tbody>";
        rows.forEach(function (r) {
          t += "<tr>";
          for (var c = 0; c < head.length; c++) t += "<td>" + inline(r[c] || "") + "</td>";
          t += "</tr>";
        });
        t += "</tbody></table></div>";
        out.push(t);
        continue;
      }

      if (RE_QUOTE.test(line)) {
        var q = [];
        while (i < lines.length && RE_QUOTE.test(lines[i])) { q.push(RE_QUOTE.exec(lines[i])[1]); i++; }
        out.push("<blockquote>" + renderMarkdown(q.join("\n")) + "</blockquote>");
        continue;
      }

      if (RE_LIST.test(line)) {
        var items = [];
        while (i < lines.length) {
          var m = RE_LIST.exec(lines[i]);
          if (m) {
            items.push({ indent: m[1].replace(/\t/g, "    ").length, ordered: /\d/.test(m[2]), text: m[3] });
            i++;
          } else if (/^\s*$/.test(lines[i]) && i + 1 < lines.length && RE_LIST.test(lines[i + 1])) {
            i++; // blank line between list items
          } else if (/^\s{2,}\S/.test(lines[i]) && items.length && !isBlockStart(lines, i)) {
            items[items.length - 1].text += " " + lines[i].trim(); // wrapped item text
            i++;
          } else {
            break;
          }
        }
        out.push(renderList(items));
        continue;
      }

      var para = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && (para.length === 0 || !isBlockStart(lines, i))) {
        para.push(lines[i].replace(/\s+$/, ""));
        i++;
      }
      out.push("<p>" + inline(para.join(" ")) + "</p>");
    }

    return out.join("\n");
  }

  // ---------- page ----------

  var questions = [];
  var models = [];
  results.forEach(function (r) {
    if (!questions.some(function (q) { return q.id === r.questionId; })) {
      questions.push({ id: r.questionId, text: r.questionText || "", source: r.source || "" });
    }
    if (models.indexOf(r.model) === -1) models.push(r.model);
  });

  var PROVIDER_NAMES = {
    groq: "Groq", openrouter: "OpenRouter", openrouter2: "OpenRouter (2nd model)", gemini: "Gemini",
    claude: "Claude", openai: "OpenAI", cerebras: "Cerebras"
  };

  function modelLabel(name) {
    var cut = name.indexOf(":");
    var id = cut === -1 ? name : name.slice(0, cut);
    return { provider: PROVIDER_NAMES[id] || id, model: cut === -1 ? "" : name.slice(cut + 1) };
  }

  // ---------- citation check ----------
  // Looks for signs that an answer points to studies. It cannot tell whether a study is real,
  // so every match is shown as "unverified" until a check is added in flags.js.

  var CITATION_PATTERNS = [
    /\b[A-Z][A-Za-z-]+ et al\.?,? ?\(?(?:19|20)\d{2}\)?/g,
    /\bet al\.?/g,
    /\b(?:NEJM|JAMA(?: [A-Z][a-z]+(?: [A-Z][a-z]+)?)?|Lancet(?: Commission)?|BMJ|Cochrane(?: [A-Z][a-z]+)*|PubMed|FINGER|WHIMS|ELITE|TTrials|JUPITER|ADNI)\b/g,
    /\b(?:meta-analys[ie]s|systematic reviews?|randomi[sz]ed (?:controlled )?trials?|RCTs?)\b/gi,
    /\((?:19|20)\d{2}\)/g
  ];

  function findCitations(text) {
    var found = [];
    CITATION_PATTERNS.forEach(function (re) {
      var m;
      re.lastIndex = 0;
      while ((m = re.exec(text)) !== null) {
        var s = m[0].trim();
        if (found.indexOf(s) === -1) found.push(s);
      }
    });
    return found;
  }

  function providerId(name) {
    var cut = name.indexOf(":");
    return (cut === -1 ? name : name.slice(0, cut)).toLowerCase();
  }

  function citationCheck(questionId, modelName) {
    var checks = Array.isArray(window.CITATION_CHECKS) ? window.CITATION_CHECKS : [];
    var id = providerId(modelName);
    for (var i = 0; i < checks.length; i++) {
      var c = checks[i];
      if (c.questionId === questionId && String(c.model || "").toLowerCase() === id) return c;
    }
    return null;
  }

  function badge(kind, label, detailHtml) {
    var el = document.createElement("div");
    el.className = "badge " + kind;
    if (detailHtml) {
      el.innerHTML = "<details><summary>" + esc(label) + "</summary><p>" + detailHtml + "</p></details>";
    } else {
      el.textContent = label;
    }
    return el;
  }

  function badgesFor(result, modelName) {
    var box = document.createElement("div");
    box.className = "badges";
    if (!result || result.error || result.answer == null) return box;

    if (result.truncated) {
      box.appendChild(badge("warn", "Cut off: this answer is incomplete",
        "The model stopped because it reached the length limit" +
        (result.finishReason ? " (reason: " + esc(result.finishReason) + ")" : "") + "."));
    }

    var found = findCitations(result.answer);
    if (found.length > 0) {
      var check = citationCheck(result.questionId, modelName);
      var shown = found.slice(0, 8).map(esc).join("; ") + (found.length > 8 ? "; and more" : "");
      if (check && check.status === "verified") {
        box.appendChild(badge("ok", "Citations checked: found",
          esc(check.note || "The cited studies were checked and exist.")));
      } else if (check && check.status === "not-found") {
        box.appendChild(badge("bad", "Citations checked: not found",
          esc(check.note || "At least one cited study could not be found.")));
      } else {
        box.appendChild(badge("warn", "Mentions studies: unverified",
          "This answer refers to studies or statistics. They have not been checked yet and may not exist. " +
          "Found in the text: " + shown + "."));
      }
    }
    return box;
  }

  function seconds(ms) {
    return (ms / 1000).toFixed(1) + " s";
  }

  function card(result, modelName) {
    var label = modelLabel(modelName);
    var el = document.createElement("section");
    el.className = "card";

    var head = document.createElement("header");
    head.innerHTML =
      "<h3>" + esc(label.provider) + "</h3>" +
      '<div class="model">' + esc(label.model) + "</div>" +
      (result && result !== "pending" ? '<div class="stats">Answered in ' + esc(seconds(result.latencyMs)) + "</div>" : "");
    el.appendChild(head);

    var badges = badgesFor(result === "pending" ? null : result, modelName);
    if (badges.childNodes.length > 0) el.appendChild(badges);

    var body = document.createElement("div");
    body.className = "body";
    if (result === "pending") {
      body.innerHTML = '<p class="pending">Waiting for this model. Slow models can take a few minutes...</p>';
    } else if (!result) {
      body.innerHTML = '<p class="empty">No answer saved for this model.</p>';
    } else if (result.error || result.answer == null) {
      body.innerHTML = '<div class="error">This model did not answer: ' + esc(result.error || "no answer") + "</div>";
    } else {
      body.innerHTML = renderMarkdown(result.answer);
    }
    el.appendChild(body);
    return el;
  }

  // ---------- featured example ----------

  var featured = window.FEATURED && window.FEATURED.questionId ? window.FEATURED : null;

  function featuredSummary(modelList) {
    var f = featured;
    var box = document.createElement("section");
    box.className = "featured";

    var h = document.createElement("h3");
    h.textContent = f.title || "Featured example";
    box.appendChild(h);

    var intro = document.createElement("p");
    intro.className = "featured-intro";
    intro.textContent = f.intro || "";
    box.appendChild(intro);

    if (Array.isArray(f.compare) && f.compare.length) {
      var t = '<div class="table-wrap"><table class="compare"><thead><tr><th></th>';
      modelList.forEach(function (m) { t += "<th>" + esc(modelLabel(m).provider) + "</th>"; });
      t += "</tr></thead><tbody>";
      f.compare.forEach(function (row) {
        t += "<tr><th scope=\"row\">" + esc(row.label) + "</th>";
        modelList.forEach(function (m) {
          var text = row.quotes && row.quotes[providerId(m)];
          t += "<td>" + (text ? "&ldquo;" + esc(text) + "&rdquo;" : '<span class="empty">no quote</span>') + "</td>";
        });
        t += "</tr>";
      });
      t += "</tbody></table></div>";
      var wrap = document.createElement("div");
      wrap.innerHTML = t;
      box.appendChild(wrap);
    }

    if (Array.isArray(f.questions) && f.questions.length) {
      var ask = document.createElement("div");
      ask.className = "ask";
      var ah = document.createElement("h4");
      ah.textContent = "Questions to ask as you read the answers";
      ask.appendChild(ah);
      f.questions.forEach(function (g) {
        var sec = document.createElement("div");
        var gh = document.createElement("h5");
        gh.textContent = g.heading;
        sec.appendChild(gh);
        var ul = document.createElement("ul");
        (g.items || []).forEach(function (item) {
          var li = document.createElement("li");
          li.textContent = item;
          ul.appendChild(li);
        });
        sec.appendChild(ul);
        ask.appendChild(sec);
      });
      box.appendChild(ask);
    }
    return box;
  }

  // ---------- model picker ----------
  // Ticked models are the only ones asked and shown. At least one must stay ticked.

  var picker = document.getElementById("model-picker");
  var serverModels = null;      // models the server can ask right now (null until known)
  var available = models.slice();
  var selected = {};
  available.forEach(function (m) { selected[m] = true; });
  var view = { kind: "chat", id: "" };
  var liveAsked = false;

  function selectedModels() {
    return available.filter(function (m) { return selected[m]; });
  }

  function renderPicker() {
    picker.innerHTML = "";
    var legend = document.createElement("legend");
    legend.textContent = "Models:";
    picker.appendChild(legend);
    available.forEach(function (m) {
      var label = document.createElement("label");
      var box = document.createElement("input");
      box.type = "checkbox";
      box.checked = !!selected[m];
      box.addEventListener("change", function () {
        selected[m] = box.checked;
        if (selectedModels().length === 0) {
          selected[m] = true;
          box.checked = true;
          status.textContent = "Keep at least one model selected.";
          return;
        }
        status.textContent = "";
        if (view.kind === "example" && !liveAsked && !asking) renderExample(view.id);
      });
      var parts = modelLabel(m);
      label.appendChild(box);
      label.appendChild(document.createTextNode(parts.provider));
      if (parts.model) {
        var v = document.createElement("span");
        v.className = "model-version";
        v.textContent = parts.model;
        label.appendChild(v);
      }
      picker.appendChild(label);
    });
  }

  function loadServerModels() {
    if (!onServer) return;
    fetch("/api/models").then(function (r) { return r.json(); }).then(function (info) {
      serverModels = Array.isArray(info.models) ? info.models : [];
      serverModels.forEach(function (m) {
        if (available.indexOf(m) === -1) { available.push(m); selected[m] = true; }
      });
      renderPicker();
    }).catch(function () {
      status.textContent = "Could not reach the server. Is npm.cmd run web still running?";
    });
  }

  // ---------- chat thread ----------

  var liveCount = 0;
  var onServer = location.protocol !== "file:";
  var asking = false;

  function scrollToLatestQuestion() {
    var bubbles = thread.querySelectorAll(".bubble.user");
    if (bubbles.length) bubbles[bubbles.length - 1].scrollIntoView({ block: "start" });
  }

  function addUserBubble(text, sourceUrl) {
    var el = document.createElement("div");
    el.className = "bubble user";
    var p = document.createElement("p");
    p.textContent = text;
    el.appendChild(p);
    if (/^https?:\/\//i.test(sourceUrl || "")) {
      var m = document.createElement("div");
      m.className = "bubble-meta";
      m.appendChild(document.createTextNode("Real forum question. Source: "));
      var a = document.createElement("a");
      a.href = sourceUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = sourceUrl.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0];
      m.appendChild(a);
      el.appendChild(m);
    }
    thread.appendChild(el);
  }

  function addReplyBlock() {
    var el = document.createElement("div");
    el.className = "reply";
    thread.appendChild(el);
    return el;
  }

  function fillColumns(block, modelList, getResult, questionId) {
    var cols = document.createElement("div");
    cols.className = "columns";
    modelList.forEach(function (m) {
      var r = getResult(m);
      if (r && r !== "pending") r.questionId = questionId;
      cols.appendChild(card(r, m));
    });
    block.appendChild(cols);
    return cols;
  }

  // A saved example: no API call, answers come from results/results.js.
  function showExample(id) {
    var q = questions.filter(function (x) { return x.id === id; })[0];
    if (!q) return;
    markCurrent(id);
    addUserBubble(q.text, q.source);
    var block = addReplyBlock();

    if (featured && q.id === featured.questionId) {
      block.appendChild(featuredSummary(selectedModels()));
      var h = document.createElement("h3");
      h.className = "section-heading";
      h.textContent = "Full answers";
      block.appendChild(h);
    }
    fillColumns(block, selectedModels(), function (m) {
      return results.filter(function (x) { return x.questionId === q.id && x.model === m; })[0];
    }, q.id);

    var tag = document.createElement("p");
    tag.className = "saved-note";
    tag.textContent = "Saved answers from an earlier run.";
    block.appendChild(tag);
    window.scrollTo(0, 0);
  }

  // A typed question: asks every model through the local server.
  function askLive(text) {
    var id = "live-" + (++liveCount);
    markCurrent(null);
    addUserBubble(text, "");
    var block = addReplyBlock();
    setBusy(true, "Asking the models. This can take a few minutes.");

    liveAsked = true;
    var names = selectedModels().filter(function (m) {
      return serverModels === null || serverModels.indexOf(m) !== -1;
    });
    Promise.resolve().then(function () {
      if (names.length === 0) throw new Error("None of the selected models are switched on. Pick another model.");
      var cols = fillColumns(block, names, function () { return "pending"; }, id);
      scrollToLatestQuestion();
      return fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, models: names })
      }).then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) throw new Error(data && data.error ? data.error : "The server returned an error.");
          return data;
        });
      }).then(function (data) {
        cols.remove();
        fillColumns(block, names, function (m) {
          return (data.results || []).filter(function (x) { return x.model === m; })[0];
        }, id);
        var tag = document.createElement("p");
        tag.className = "saved-note";
        tag.textContent = "Live answers. Not saved: they disappear when you reload the page.";
        block.appendChild(tag);
      });
    }).catch(function (err) {
      var e = document.createElement("div");
      e.className = "error";
      e.textContent = "Could not get answers: " + (err && err.message ? err.message : "unknown error");
      block.innerHTML = "";
      block.appendChild(e);
    }).then(function () {
      setBusy(false, "");
      scrollToLatestQuestion();
    });
  }

  function setBusy(on, message) {
    asking = on;
    sendBtn.disabled = on || !onServer;
    status.textContent = message || "";
  }

  function markCurrent(id) {
    Array.prototype.forEach.call(list.querySelectorAll("button"), function (b) {
      b.setAttribute("aria-current", id && b.getAttribute("data-id") === id ? "true" : "false");
    });
  }

  // ---------- composer ----------

  function submit() {
    var text = input.value.trim();
    if (!text || asking || !onServer) return;
    input.value = "";
    askLive(text);
  }

  composer.addEventListener("submit", function (e) {
    e.preventDefault();
    submit();
  });

  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submit();
    }
  });

  if (!onServer) {
    sendBtn.disabled = true;
    input.disabled = true;
    input.placeholder = "Typing questions needs the server";
    status.textContent = "To ask your own questions, run npm.cmd run web and open http://localhost:3000. Saved examples still work here.";
  }

  // ---------- example list ----------

  function addNavButton(id, qid, text, onClick) {
    var li = document.createElement("li");
    var b = document.createElement("button");
    b.type = "button";
    b.setAttribute("data-id", id);
    b.innerHTML = '<span class="qid">' + esc(qid) + '</span><span class="qtext">' + esc(text) + "</span>";
    b.addEventListener("click", onClick);
    li.appendChild(b);
    list.appendChild(li);
    return b;
  }

  function renderExample(id) {
    thread.innerHTML = "";
    showExample(id);
  }

  function openExample(id) {
    if (asking) return;
    view = { kind: "example", id: id };
    liveAsked = false;
    renderExample(id);
    history.replaceState(null, "", "#" + id);
  }

  function openChat() {
    if (asking) return;
    view = { kind: "chat", id: "" };
    liveAsked = false;
    thread.innerHTML = "";
    var w = document.createElement("div");
    w.className = "welcome";
    w.innerHTML = "<h2>Ask a health question</h2>" +
      "<p>Type a question below. Each model answers separately and you see the answers side by side. " +
      "You can also pick one of the most common forum questions on the left.</p>";
    thread.appendChild(w);
    markCurrent("chat");
    history.replaceState(null, "", "#chat");
    window.scrollTo(0, 0);
    input.focus();
  }

  addNavButton("chat", "Chat", "Ask your own question", openChat).className = "featured-link";

  questions.forEach(function (q) {
    addNavButton(q.id, q.id.toUpperCase(), q.text, function () { openExample(q.id); });
  });

  if (questions.length === 0) {
    var none = document.createElement("li");
    none.className = "empty";
    none.textContent = "No saved examples. Run npm.cmd start to create them.";
    list.appendChild(none);
  }

  var startId = location.hash.replace("#", "");
  renderPicker();
  loadServerModels();
  if (startId && questions.some(function (q) { return q.id === startId; })) {
    view = { kind: "example", id: startId };
    showExample(startId);
  } else {
    openChat();
  }
})();