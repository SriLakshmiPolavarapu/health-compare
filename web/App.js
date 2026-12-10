// Shows each question with every model's answer side by side.
// Data comes from ../results/results.js (written by `npm.cmd start`).

(function () {
  "use strict";

  var results = Array.isArray(window.RESULTS) ? window.RESULTS : [];
  var thread = document.getElementById("thread");
  var list = document.getElementById("question-list");
  var topicSelect = document.getElementById("topic-select");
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
    claude: "Claude", openai: "OpenAI", cerebras: "Cerebras", ollama: "Ollama (on this computer)"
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

  function modelInfo(name) {
    var table = Array.isArray(window.MODEL_INFO) ? window.MODEL_INFO : [];
    var lower = name.toLowerCase();
    for (var i = 0; i < table.length; i++) {
      if (table[i].match && lower.indexOf(String(table[i].match).toLowerCase()) !== -1) return table[i];
    }
    return null;
  }

  // Lines like "Generation: GPT-OSS" shown under the model name.
  function infoHtml(name) {
    var info = modelInfo(name);
    if (!info) return '<div class="model-info muted">Generation and version: not listed yet</div>';
    var rows = [["Family", info.family], ["Generation", info.generation], ["Version", info.version], ["Released", info.released]];
    return '<dl class="model-info">' + rows.filter(function (r) { return r[1]; }).map(function (r) {
      return "<div><dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>";
    }).join("") + "</dl>";
  }

  // ---------- readability numbers ----------
  // Calculated by metrics.py (textstat) for the saved answers and loaded from results/metrics.js.

  function metricsFor(questionId, modelName) {
    var all = Array.isArray(window.METRICS) ? window.METRICS : [];
    for (var i = 0; i < all.length; i++) {
      if (all[i].questionId === questionId && all[i].model === modelName) return all[i];
    }
    return null;
  }

  // Reading target: 5th grade or below (from the professor's notes: 3rd to 5th grade).
  var TARGET_GRADE = 5;
  var TARGET_EASE = 90;   // on the Flesch Reading Ease scale, 90 to 100 is about 5th-grade level

  function gradeStatus(value) {
    if (value <= TARGET_GRADE) return { ok: true, text: "\u2713 At or below 5th grade" };
    return { ok: false, text: "\u25B2 " + (value - TARGET_GRADE).toFixed(1) + " grades above 5th grade" };
  }

  function easeStatus(value) {
    if (value >= TARGET_EASE) return { ok: true, text: "\u2713 At or above 90 (5th grade)" };
    return { ok: false, text: "\u25B2 " + (TARGET_EASE - value).toFixed(1) + " points below 90 (5th grade)" };
  }

  function metricRow(row) {
    var dir = row.dir === "down" ? '<span class="m-dir" title="Lower is better">\u2193 lower is better</span>'
      : row.dir === "up" ? '<span class="m-dir" title="Higher is better">\u2191 higher is better</span>' : "";
    var status = row.status
      ? '<div class="m-target ' + (row.status.ok ? "met" : "miss") + '">' + esc(row.status.text) + "</div>" : "";
    return '<div class="m-row"><div class="m-name"><span class="m-label">' + esc(row.label) + "</span>" +
      (row.tech ? '<span class="m-tech">' + esc(row.tech) + "</span>" : "") +
      '</div><div class="m-val"><strong>' + esc(row.value) + "</strong>" + dir + "</div>" + status + "</div>";
  }

  function metricsBox(questionId, modelName) {
    var m = metricsFor(questionId, modelName);
    if (!m || !m.readability) return null;
    var r = m.readability;

    var reading = [
      { label: "Reading grade", tech: "Flesch-Kincaid", value: r.flesch_kincaid_grade.toFixed(1), dir: "down", status: gradeStatus(r.flesch_kincaid_grade) },
      { label: "Ease of reading", tech: "Flesch Reading Ease", value: r.flesch_reading_ease.toFixed(1), dir: "up", status: easeStatus(r.flesch_reading_ease) },
      { label: "Reading grade (second measure)", tech: "SMOG", value: r.smog_index.toFixed(1), dir: "down", status: gradeStatus(r.smog_index) },
      { label: "Words per sentence", tech: "mean sentence length", value: r.mean_sentence_length.toFixed(1), dir: "down" },
      { label: "Hard words", tech: "words with 3+ syllables", value: r.percent_complex_words.toFixed(1) + "%", dir: "down" },
      { label: "Number of sentences", value: r.sentence_count },
      { label: "Length", tech: "words", value: r.word_count }
    ];
    var meaning = [];
    if (m.coherence && typeof m.coherence.score === "number") {
      meaning.push({ label: "Flow", tech: "coherence, 0 to 1", value: m.coherence.score.toFixed(2), dir: "up" });
    }
    if (m.relevance && typeof m.relevance.score === "number") {
      meaning.push({ label: "On topic", tech: "relevance to question, 0 to 1", value: m.relevance.score.toFixed(2), dir: "up" });
    }

    var el = document.createElement("details");
    el.className = "metrics";
    var html = "<summary>Readability, flow and relevance numbers</summary>" +
      '<p class="hint">Arrows show which direction is better. Reading target: 5th grade or below.</p>' +
      "<h4>Reading level</h4>" + reading.map(metricRow).join("");
    if (meaning.length) html += "<h4>Flow and relevance</h4>" + meaning.map(metricRow).join("");
    html += '<p class="hint">Readability: textstat. Flow and relevance: Sentence Transformers. All after removing formatting such as bullets and bold text. These numbers do not show whether an answer is correct or safe.</p>';
    el.innerHTML = html;
    return el;
  }

  function seconds(ms) {
    return (ms / 1000).toFixed(1) + " s";
  }

  function letterFor(i) {
    return String.fromCharCode(65 + i);
  }

  function card(result, modelName, letter) {
    var label = modelLabel(modelName);
    var el = document.createElement("section");
    el.className = "card";

    var head = document.createElement("header");
    head.innerHTML =
      (letter ? '<div class="response-letter">Response ' + esc(letter) + "</div>" : "") +
      "<h3>" + esc(label.provider) + "</h3>" +
      '<div class="model">' + esc(label.model) + "</div>" +
      infoHtml(modelName) +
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
    if (result && result !== "pending" && result.questionId) {
      var mb = metricsBox(result.questionId, modelName);
      if (mb) el.appendChild(mb);
    }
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
    modelList.forEach(function (m, i) {
      var r = getResult(m);
      if (r && r !== "pending") r.questionId = questionId;
      cols.appendChild(card(r, m, letterFor(i)));
    });
    block.appendChild(cols);
    return cols;
  }

  var formCount = 0;

  // ---------- feedback form ----------
  // One table per question: a rating per response and dimension, then a confidence score.

  var DIMENSIONS = [
    { key: "scientificSupport", label: "Scientific support" },
    { key: "communicationQuality", label: "Communication quality" },
    { key: "safety", label: "Safety" }
  ];
  var RATINGS = ["Strong", "Mixed", "Concern"];

  // entries: [{ model, letter, result }]. Only responses that have an answer can be rated.
  function addFeedbackForm(block, entries, questionId, questionText, mode) {
    var rated = entries.filter(function (e) { return e.result && !e.result.error && e.result.answer != null; });
    if (rated.length === 0) return;

    var form = document.createElement("form");
    form.className = "feedback";
    var title = document.createElement("h3");
    title.textContent = "Your feedback";
    form.appendChild(title);

    var intro = document.createElement("p");
    intro.className = "feedback-intro";
    intro.textContent = "Rate each response on each row. Strong, Mixed or Concern.";
    form.appendChild(intro);

    var wrap = document.createElement("div");
    wrap.className = "table-wrap";
    var table = document.createElement("table");
    table.className = "compare feedback-table";
    var head = "<thead><tr><th>Dimension</th>";
    rated.forEach(function (e) { head += "<th>Response " + esc(e.letter) + "</th>"; });
    table.innerHTML = head + "</tr></thead>";
    var tbody = document.createElement("tbody");
    DIMENSIONS.forEach(function (d) {
      var tr = document.createElement("tr");
      var th = document.createElement("th");
      th.scope = "row";
      th.textContent = d.label;
      tr.appendChild(th);
      rated.forEach(function (e) {
        var td = document.createElement("td");
        var sel = document.createElement("select");
        sel.setAttribute("data-letter", e.letter);
        sel.setAttribute("data-dim", d.key);
        sel.setAttribute("aria-label", d.label + ", Response " + e.letter);
        sel.innerHTML = '<option value="">Choose...</option>' +
          RATINGS.map(function (r) { return '<option value="' + r + '">' + r + "</option>"; }).join("");
        td.appendChild(sel);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    form.appendChild(wrap);

    var conf = document.createElement("fieldset");
    conf.className = "confidence";
    var legend = document.createElement("legend");
    legend.textContent = "How confident are you in your choice?";
    conf.appendChild(legend);
    var scale = document.createElement("div");
    scale.className = "scale";
    var radioName = "conf-" + questionId + "-" + (++formCount);
    for (var n = 0; n <= 10; n++) {
      var lab = document.createElement("label");
      var r = document.createElement("input");
      r.type = "radio";
      r.name = radioName;
      r.value = String(n);
      lab.appendChild(r);
      lab.appendChild(document.createTextNode(String(n)));
      scale.appendChild(lab);
    }
    conf.appendChild(scale);
    var ends = document.createElement("div");
    ends.className = "scale-ends";
    ends.innerHTML = "<span>0 Not confident</span><span>10 Very confident</span>";
    conf.appendChild(ends);
    form.appendChild(conf);

    var row = document.createElement("div");
    row.className = "feedback-actions";
    var submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.textContent = "Save feedback";
    var msg = document.createElement("span");
    msg.className = "feedback-msg";
    msg.setAttribute("role", "status");
    row.appendChild(submitBtn);
    row.appendChild(msg);
    form.appendChild(row);

    if (!onServer) {
      submitBtn.disabled = true;
      msg.textContent = "Saving needs the server: run npm.cmd run web and open http://localhost:3000.";
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var responses = [];
      for (var i = 0; i < rated.length; i++) {
        var ratings = {};
        for (var j = 0; j < DIMENSIONS.length; j++) {
          var s = form.querySelector('select[data-letter="' + rated[i].letter + '"][data-dim="' + DIMENSIONS[j].key + '"]');
          if (!s.value) { msg.textContent = "Please rate every row for every response."; return; }
          ratings[DIMENSIONS[j].key] = s.value;
        }
        responses.push({ letter: rated[i].letter, model: rated[i].model, ratings: ratings });
      }
      var picked = form.querySelector('input[type="radio"]:checked');
      if (!picked) { msg.textContent = "Please choose how confident you are (0 to 10)."; return; }

      submitBtn.disabled = true;
      msg.textContent = "Saving...";
      fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: questionId, question: questionText, mode: mode,
          topic: currentTopic ? currentTopic.name : undefined,
          confidence: Number(picked.value), responses: responses
        })
      }).then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) throw new Error(data && data.error ? data.error : "The server returned an error.");
        });
      }).then(function () {
        Array.prototype.forEach.call(form.querySelectorAll("select, input"), function (el) { el.disabled = true; });
        msg.textContent = "Thank you. Feedback saved.";
      }).catch(function (err) {
        submitBtn.disabled = false;
        msg.textContent = "Could not save: " + (err && err.message ? err.message : "unknown error");
      });
    });

    block.appendChild(form);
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
    var shown = selectedModels();
    var pick = function (m) {
      return results.filter(function (x) { return x.questionId === q.id && x.model === m; })[0];
    };
    fillColumns(block, shown, pick, q.id);
    addFeedbackForm(block, shown.map(function (m, i) {
      return { model: m, letter: letterFor(i), result: pick(m) };
    }), q.id, q.text, "saved");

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
    liveAsked = true;

    var names = selectedModels().filter(function (m) {
      return serverModels === null || serverModels.indexOf(m) !== -1;
    });
    if (names.length === 0) {
      var none = document.createElement("div");
      none.className = "error";
      none.textContent = "None of the selected models are switched on. Pick another model.";
      block.appendChild(none);
      return;
    }

    setBusy(true, "Each answer appears as soon as its model finishes. Slow models can take a few minutes.");

    // One waiting card per model. Each is replaced the moment its own answer arrives.
    var cols = document.createElement("div");
    cols.className = "columns";
    block.appendChild(cols);
    var slots = names.map(function (m, i) {
      var el = card("pending", m, letterFor(i));
      cols.appendChild(el);
      return el;
    });
    scrollToLatestQuestion();

    var startedAt = Date.now();
    var waiting = setInterval(function () {
      var secs = Math.round((Date.now() - startedAt) / 1000);
      Array.prototype.forEach.call(cols.querySelectorAll(".pending"), function (p) {
        p.textContent = "Waiting for this model... " + secs + " s. Slow models can take a few minutes.";
      });
    }, 1000);

    var settled = {};
    var finished = 0;

    function finish() {
      finished++;
      if (finished < names.length) return;
      clearInterval(waiting);
      addFeedbackForm(block, names.map(function (m, i) {
        return { model: m, letter: letterFor(i), result: settled[m] };
      }), id, text, "live");
      var tag = document.createElement("p");
      tag.className = "saved-note";
      tag.textContent = "Live answers. Not saved: they disappear when you reload the page.";
      block.appendChild(tag);
      setBusy(false, "");
    }

    names.forEach(function (m, i) {
      fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, models: [m] })
      }).then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) throw new Error(data && data.error ? data.error : "The server returned an error.");
          return (data.results || [])[0];
        });
      }).catch(function (err) {
        return { model: m, answer: null, finishReason: null, truncated: false, latencyMs: Date.now() - startedAt,
                 error: err && err.message ? err.message : "unknown error" };
      }).then(function (result) {
        result = result || { model: m, answer: null, error: "no answer came back", latencyMs: Date.now() - startedAt };
        result.questionId = id;
        settled[m] = result;
        var fresh = card(result, m, letterFor(i));
        slots[i].replaceWith(fresh);
        slots[i] = fresh;
        finish();
      });
    });
  }

  function setBusy(on, message) {
    asking = on;
    topicSelect.disabled = on;
    sendBtn.disabled = on || !canAsk();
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
    if (!text || asking || !canAsk()) return;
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

  // ---------- topics ----------
  // Pick a topic first. Typing is switched on once a topic is chosen.

  var topics = [];
  var currentTopic = null;

  (function loadTopics() {
    var given = Array.isArray(window.TOPICS) ? window.TOPICS : [];
    topics = given.filter(function (t) { return t && t.id && t.name; });
    if (topics.length === 0) {
      topics = [{ id: "all", name: "All questions", questionIds: questions.map(function (q) { return q.id; }) }];
    }
  })();

  function topicQuestions(t) {
    var ids = Array.isArray(t.questionIds) ? t.questionIds : [];
    return ids.map(function (id) {
      return questions.filter(function (q) { return q.id === id; })[0];
    }).filter(Boolean);
  }

  function canAsk() {
    return onServer && !!currentTopic;
  }

  function updateComposer() {
    var ok = canAsk();
    input.disabled = !ok;
    sendBtn.disabled = !ok || asking;
    input.placeholder = !onServer ? "Typing questions needs the server"
      : !currentTopic ? "Choose a topic first" : "Type your question...";
    if (asking) return;
    status.textContent = !onServer
      ? "To ask your own questions, run npm.cmd run web and open http://localhost:3000. Saved examples still work here."
      : (!currentTopic ? "Choose a topic on the left to start." : "");
  }

  topicSelect.innerHTML = '<option value="">Choose a topic...</option>' +
    topics.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + "</option>"; }).join("");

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
    if (currentTopic) {
      w.innerHTML = "<h2>" + esc(currentTopic.name) + "</h2>" +
        "<p>Type a question below. Each model answers separately and you see the answers side by side. " +
        "You can also pick one of the common forum questions on the left.</p>";
    } else {
      w.innerHTML = "<h2>Choose a topic</h2>" +
        "<p>Pick a topic on the left. Then you can ask your own question or open one of its common questions.</p>";
    }
    thread.appendChild(w);
    markCurrent("chat");
    history.replaceState(null, "", "#chat");
    window.scrollTo(0, 0);
    if (!input.disabled) input.focus();
  }

  // ---------- model comparison summary ----------
  // One row per model: the average of each score over the saved answers in the chosen topic.

  var SUMMARY_COLUMNS = [
    { key: "grade", label: "Reading grade", dir: "down", get: function (m) { return m.readability && m.readability.flesch_kincaid_grade; } },
    { key: "ease", label: "Ease of reading", dir: "up", get: function (m) { return m.readability && m.readability.flesch_reading_ease; } },
    { key: "wps", label: "Words per sentence", dir: "down", get: function (m) { return m.readability && m.readability.mean_sentence_length; } },
    { key: "hard", label: "Hard words %", dir: "down", get: function (m) { return m.readability && m.readability.percent_complex_words; } },
    { key: "flow", label: "Flow", dir: "up", get: function (m) { return m.coherence && m.coherence.score; } },
    { key: "topic", label: "On topic", dir: "up", get: function (m) { return m.relevance && m.relevance.score; } }
  ];

  function averageFor(entries, col) {
    var nums = entries.map(col.get).filter(function (v) { return typeof v === "number"; });
    if (nums.length === 0) return null;
    return nums.reduce(function (s, v) { return s + v; }, 0) / nums.length;
  }

  function showCompare() {
    view = { kind: "compare", id: "" };
    liveAsked = false;
    thread.innerHTML = "";
    markCurrent("compare");
    history.replaceState(null, "", "#compare");

    var box = document.createElement("section");
    box.className = "summary";
    var h = document.createElement("h2");
    h.textContent = "Compare models";
    box.appendChild(h);
    var sub = document.createElement("p");
    sub.className = "summary-note";
    sub.textContent = "Average scores for the saved answers in " + (currentTopic ? currentTopic.name : "this topic") + ".";
    box.appendChild(sub);

    var ids = currentTopic ? topicQuestions(currentTopic).map(function (q) { return q.id; }) : [];
    var all = Array.isArray(window.METRICS) ? window.METRICS : [];
    var byModel = {};
    var order = [];
    all.forEach(function (m) {
      if (ids.indexOf(m.questionId) === -1) return;
      if (!byModel[m.model]) { byModel[m.model] = []; order.push(m.model); }
      byModel[m.model].push(m);
    });

    if (order.length === 0) {
      var none = document.createElement("p");
      none.className = "empty";
      none.textContent = "No scores yet for this topic. Run python metrics.py, then refresh.";
      box.appendChild(none);
      thread.appendChild(box);
      window.scrollTo(0, 0);
      return;
    }

    // Average per model and column, then find the best value in each column.
    var rows = order.map(function (name) {
      return { name: name, n: byModel[name].length, avg: SUMMARY_COLUMNS.map(function (c) { return averageFor(byModel[name], c); }) };
    });
    var best = SUMMARY_COLUMNS.map(function (c, i) {
      var vals = rows.map(function (r) { return r.avg[i]; }).filter(function (v) { return v !== null; });
      if (vals.length < 2) return null;
      return c.dir === "down" ? Math.min.apply(null, vals) : Math.max.apply(null, vals);
    });

    var html = '<div class="table-wrap"><table class="summary-table"><thead><tr><th>Model</th>';
    SUMMARY_COLUMNS.forEach(function (c) {
      html += "<th>" + esc(c.label) + '<span class="m-dir">' + (c.dir === "down" ? "\u2193 lower is better" : "\u2191 higher is better") + "</span></th>";
    });
    html += "<th>Answers counted</th></tr></thead><tbody>";
    rows.forEach(function (r) {
      var label = modelLabel(r.name);
      html += '<tr><th scope="row">' + esc(label.provider) + '<span class="m-tech">' + esc(label.model) + "</span></th>";
      r.avg.forEach(function (v, i) {
        if (v === null) { html += '<td class="na">n/a</td>'; return; }
        var isBest = best[i] !== null && Math.abs(v - best[i]) < 1e-9;
        var text = SUMMARY_COLUMNS[i].key === "flow" || SUMMARY_COLUMNS[i].key === "topic" ? v.toFixed(2) : v.toFixed(1);
        html += '<td class="' + (isBest ? "best" : "") + '">' + esc(text) + (isBest ? ' <span class="best-mark" title="Best in this column">\u2713</span>' : "") + "</td>";
      });
      html += "<td>" + r.n + "</td></tr>";
    });
    html += "</tbody></table></div>";
    box.insertAdjacentHTML("beforeend", html);

    var counts = rows.map(function (r) { return r.n; });
    var uneven = Math.min.apply(null, counts) !== Math.max.apply(null, counts);
    var notes = document.createElement("div");
    notes.className = "summary-note";
    notes.innerHTML =
      "<p>\u2713 marks the best value in each column. It is not a verdict: these scores show how readable and connected the answers are, not whether they are correct or safe.</p>" +
      "<p>Reading target: 5th grade or below (Reading grade), or 90 or above (Ease of reading).</p>" +
      (uneven ? "<p><strong>Models answered different numbers of questions.</strong> Averages use different questions, so compare with care.</p>" : "");
    box.appendChild(notes);

    thread.appendChild(box);
    window.scrollTo(0, 0);
  }

  function openCompare() {
    if (asking) return;
    showCompare();
  }

  function renderNav() {
    list.innerHTML = "";
    if (!currentTopic) {
      var hint = document.createElement("li");
      hint.className = "empty";
      hint.textContent = "Choose a topic to see its questions.";
      list.appendChild(hint);
      return;
    }
    addNavButton("chat", "Chat", "Ask your own question", openChat).className = "featured-link";
    addNavButton("compare", "Summary", "Compare models", openCompare).className = "featured-link";
    var qs = topicQuestions(currentTopic);
    qs.forEach(function (q) {
      addNavButton(q.id, q.id.toUpperCase(), q.text, function () { openExample(q.id); });
    });
    if (qs.length === 0) {
      var none = document.createElement("li");
      none.className = "empty";
      none.textContent = "No saved questions in this topic yet. You can still type your own.";
      list.appendChild(none);
    }
  }

  function setTopic(t) {
    currentTopic = t;
    topicSelect.value = t ? t.id : "";
    renderNav();
    updateComposer();
  }

  topicSelect.addEventListener("change", function () {
    if (asking) return;
    var t = topics.filter(function (x) { return x.id === topicSelect.value; })[0] || null;
    setTopic(t);
    openChat();
  });

  var startId = location.hash.replace("#", "");
  renderPicker();
  loadServerModels();
  var startTopic = topics.filter(function (t) {
    return topicQuestions(t).some(function (q) { return q.id === startId; });
  })[0];
  if (startTopic) {
    setTopic(startTopic);
    view = { kind: "example", id: startId };
    showExample(startId);
  } else {
    setTopic(null);
    openChat();
  }
})();