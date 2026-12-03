(() => {
  const widget = document.querySelector(".ai-guide-widget");
  if (!widget) return;

  const launcher = widget.querySelector(".ai-guide-launcher");
  const panel = widget.querySelector(".ai-guide-panel");
  const closeButton = widget.querySelector(".ai-guide-close");
  const messages = widget.querySelector(".ai-guide-messages");
  const form = widget.querySelector(".ai-guide-form");
  const input = widget.querySelector("#ai-guide-input");
  let hasWelcomed = false;
  let visitorName = "";
  const conversation = [];

  const answers = [
    {
      match: /\b(hello|hi|hey|good morning|good evening)\b/,
      text: "Hello! I’m the SATHRYX website guide. Ask me about services, courses, tuition, enrollment, or how to get in touch."
    },
    {
      match: /\b(fee|fees|price|pricing|cost|tuition rate|how much)\b/,
      text: "School tuition is currently estimated at ₹100 per selected subject per month. College course figures on the enrollment page are sample estimates, not a final quote. SATHRYX confirms the course fee and availability with you before confirming a place.",
      link: ["/enroll", "View estimate"]
    },
    {
      match: /\b(course|courses|learn|learning|training|class|classes)\b/,
      text: "SATHRYX learning paths include Embedded C, Python, C++, Generative AI, Artificial Intelligence, Embedded Systems, Web Development, Internet of Things, and AI & Machine Learning. School tuition is available for standards 1–12. Choose Enroll to select courses or tuition subjects and see an estimate.",
      link: ["/enroll", "Explore courses and enroll"]
    },
    {
      match: /\b(school|standard|subject|subjects|tutor|tuition|homework)\b/,
      text: "School tuition is for standards 1–12. Students can choose Tamil, English, Maths, Science, Social Science, or Hindi. The current sample estimate is ₹100 per selected subject per month. Final class details and availability are confirmed by SATHRYX.",
      link: ["/enroll?type=school", "Enroll for school tuition"]
    },
    {
      match: /\b(enroll|enrol|register|admission|apply|join a course|sign up)\b/,
      text: "Use the enrollment page to choose school tuition or college courses. It asks for your name, email, contact number, institution, and address, then shows an estimate. There is no payment on the form; SATHRYX will follow up to confirm the final details.",
      link: ["/enroll", "Open enrollment"]
    },
    {
      match: /\b(service|services|business|website|web app|mobile app|application|design|branding|robot|embedded|iot|automation|data|ai solution|ai|promotion)\b/,
      text: "SATHRYX supports businesses with websites and web applications, mobile apps, UI/UX, AI and generative AI, automation, data dashboards, embedded systems and IoT, robotics, branding and graphic design, creative media, and digital promotion. Tell us what your business needs and we’ll point you to the right service.",
      link: ["/#contact", "Send a business enquiry"]
    },
    {
      match: /\b(founder|sahaya|sathish|result|results|marks|achievement|award|journey)\b/,
      text: "SATHRYX was founded by Sahaya Sathish S. The learning section shares his personal Class XII result record (510 total, PASS) and a community award-ceremony photo as milestones from his own journey. They’re personal examples, not a promise of the same result for every learner."
    },
    {
      match: /\b(workshop|showcase|gallery|challenge|rangoli|portfolio)\b/,
      text: "The website showcase includes SATHRYX Generative AI workshop moments, learner and mentoring photos, creative AI challenges, and a digital rangoli activity. Explore the gallery on the SATHRYX homepage for the displayed work.",
      link: ["/#showcase", "Open the showcase"]
    },
    {
      match: /\b(location|address|where|map|visit)\b/,
      text: "The website links to a Google Maps search for SATHRYX. Please confirm the matching listing and current location details before travelling.",
      link: ["https://www.google.com/maps/search/?api=1&query=SATHRYX", "Search SATHRYX on Google Maps"]
    },
    {
      match: /\b(contact|email|phone|response|respond|business day|quote|order|project|consultation)\b/,
      text: "For a business project, use the consultation form to share your name, business, email, phone, service, and project details. SATHRYX aims to respond within one business day. Email sathryx@gmail.com or WhatsApp +91 9372344126.",
      link: ["/#contact", "Open the business enquiry form"]
    },
    {
      match: /\b(mission|initiative|about sathryx|what is sathryx|purpose|vision)\b/,
      text: "SATHRYX brings learning, creativity, and technology together. Its work includes practical digital solutions for businesses and guided opportunities for learners to explore programming, AI, embedded technology, and connected systems. The guiding idea is Learn · Create · Grow."
    }
  ];

  function addMessage(text, role, link) {
    const bubble = document.createElement("div");
    bubble.className = `ai-chat-message ${role === "user" ? "ai-chat-user" : "ai-chat-assistant"}`;
    bubble.textContent = text;
    if (link) {
      const anchor = document.createElement("a");
      anchor.className = "ai-chat-link";
      anchor.href = link[0];
      anchor.textContent = link[1];
      if (link[0].startsWith("https://")) {
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
      }
      bubble.append(document.createElement("br"), anchor);
    }
    messages.appendChild(bubble);
    while (messages.children.length > 30) messages.firstElementChild.remove();
    messages.scrollTop = messages.scrollHeight;
    return bubble;
  }

  function answerQuestion(question) {
    const normalized = question.toLowerCase().trim();
    const introduction = question.match(/\bmy name is\s+([A-Za-z][A-Za-z'’-]{0,39})/i);
    if (introduction) {
      visitorName = introduction[1];
      return { text: `Nice to meet you, ${visitorName}. What would you like to know about SATHRYX?` };
    }
    if (/\bwhat(?:'s| is) my name\b/.test(normalized)) {
      return visitorName
        ? { text: `You told me your name is ${visitorName}.` }
        : { text: "I don’t know your name yet. Tell me “My name is …” in this chat, and I can remember it while we’re talking." };
    }
    return answers.find(item => item.match.test(normalized)) || {
      text: "I can help with SATHRYX’s services, courses, school tuition, sample fees, enrollment, founder story, and contact details. Try one of those topics, or send a business enquiry to the team.",
      link: ["/#contact", "Contact SATHRYX"]
    };
  }

  async function ask(question) {
    const cleanQuestion = question.trim();
    if (!cleanQuestion) return;
    addMessage(cleanQuestion, "user");
    conversation.push({ role: "user", content: cleanQuestion });
    const pending = addMessage("Thinking…", "assistant");
    const sendButton = form.querySelector('button[type="submit"]');
    input.disabled = true;
    sendButton.disabled = true;
    try {
      const response = await fetch("/api/ai-chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: conversation.slice(-8) })
      });
      const result = await response.json();
      if (!response.ok || !result.answer) throw new Error(result.error || "AI reply unavailable");
      pending.remove();
      conversation.push({ role: "assistant", content: result.answer });
      addMessage(result.answer, "assistant");
    } catch (_) {
      pending.remove();
      const fallback = answerQuestion(cleanQuestion);
      addMessage(`I can still share this quick answer from the website: ${fallback.text}`, "assistant", fallback.link);
    } finally {
      input.disabled = false;
      sendButton.disabled = false;
      input.focus();
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) {
      if (!hasWelcomed) hasWelcomed = true;
      input.focus();
    } else {
      launcher.focus();
    }
  }

  launcher.addEventListener("click", () => setOpen(panel.hidden));
  closeButton.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) setOpen(false);
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const question = input.value;
    input.value = "";
    ask(question);
  });
  widget.querySelectorAll(".ai-guide-suggestions button").forEach(button => {
    button.addEventListener("click", () => ask(button.textContent));
  });
})();
