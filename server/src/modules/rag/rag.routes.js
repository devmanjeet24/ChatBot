// const express = require("express");
// const axios = require("axios");
// const authMiddleware = require("../../middleware/auth.middleware");
// const { askQuestion, generateTitle } = require("./rag.service");
// const {
//   saveMessage,
//   getConversationMessages,
// } = require("../message/message.service");
// const {
//   updateConversationTitle,
// } = require("../conversation/conversation.service");
// const Conversation = require("../conversation/conversation.model");

// const router = express.Router();


// // ===============================
// // NORMAL ASK ROUTE
// // ===============================
// router.post("/ask", authMiddleware, async (req, res, next) => {
//   try {
//     const { question, conversationId } = req.body;

//     if (!question) {
//       return res.status(400).json({
//         success: false,
//         message: "Question is required",
//       });
//     }

//     let convId = conversationId;

//     // 🔥 Auto create conversation
//     if (!convId) {
//       const conversation = await Conversation.create({
//         userId: req.user.id,
//       });

//       convId = conversation._id;
//     }

//     // 1️⃣ Save user message
//     await saveMessage({
//       conversationId: convId,
//       role: "user",
//       content: question,
//     });

//     // 2️⃣ Get conversation
//     const conversation = await Conversation.findById(convId);

//     // 3️⃣ Get previous messages
//     const previousMessages = await getConversationMessages(convId);

//     // 4️⃣ Auto title generation
//     if (
//       previousMessages.length === 1 &&
//       conversation.title === "New Chat"
//     ) {
//       const newTitle = await generateTitle(question);
//       await updateConversationTitle(convId, newTitle);
//     }

//     // 5️⃣ Ask RAG
//     const result = await askQuestion(
//       question,
//       previousMessages
//     );

//     // 6️⃣ Save assistant response
//     await saveMessage({
//       conversationId: convId,
//       role: "assistant",
//       content: result.answer,
//       sources: result.sources,
//     });

//     res.status(200).json({
//       success: true,
//       data: {
//         ...result,
//         conversationId: convId,
//       },
//     });

//   } catch (error) {
//     next(error);
//   }
// });


// // ===============================
// // STREAM ROUTE
// // ===============================
// router.post("/stream", authMiddleware, async (req, res) => {
//   try {
//     const { question, conversationId } = req.body;

//     if (!question) {
//       return res.status(400).json({
//         success: false,
//         message: "Question is required",
//       });
//     }

//     let convId = conversationId;

//     // 🔥 Auto create conversation
//     if (!convId) {
//       const conversation = await Conversation.create({
//         userId: req.user.id,
//       });

//       convId = conversation._id;
//     }

//     res.setHeader("Content-Type", "text/event-stream");
//     res.setHeader("Cache-Control", "no-cache");
//     res.setHeader("Connection", "keep-alive");

//     // 1️⃣ Save user message
//     await saveMessage({
//       conversationId: convId,
//       role: "user",
//       content: question,
//     });

//     const response = await axios.post(
//       `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?key=${process.env.GEMINI_API_KEY}`,
//       {
//         contents: [
//           {
//             parts: [{ text: question }],
//           },
//         ],
//       }
//     );

//     let fullText = "";

//     for (const chunk of response.data) {
//       const text =
//         chunk.candidates?.[0]?.content?.parts?.[0]?.text || "";

//       if (text) {
//         fullText += text;

//         res.write(
//           `data: ${JSON.stringify({ text })}\n\n`
//         );
//       }
//     }

//     // 2️⃣ Save assistant message
//     if (fullText.trim()) {
//       await saveMessage({
//         conversationId: convId,
//         role: "assistant",
//         content: fullText,
//       });
//     }

//     res.write(`data: [DONE]\n\n`);
//     res.end();

//   } catch (error) {
//     console.error("Streaming error:", error);
//     res.end();
//   }
// });

// module.exports = router;






const express = require("express");
const axios = require("axios");
const authMiddleware = require("../../middleware/auth.middleware");
const { askQuestion, generateTitle } = require("./rag.service");
const { buildPrompt } = require("./prompt.service");
const { retrieveRelevantChunks } = require("./retrieval.service");

const {
  saveMessage,
  getConversationMessages,
} = require("../message/message.service");

const {
  updateConversationTitle,
} = require("../conversation/conversation.service");

const Conversation = require("../conversation/conversation.model");

const router = express.Router();


// ===============================
// NORMAL ASK ROUTE
// ===============================
router.post("/ask", authMiddleware, async (req, res, next) => {
  try {
    const { question, conversationId } = req.body;

    if (!question) {
      return res.status(400).json({
        success: false,
        message: "Question is required",
      });
    }

    let convId = conversationId;

    if (!convId) {
      const conversation = await Conversation.create({
        userId: req.user.id,
      });

      convId = conversation._id;
    }

    await saveMessage({
      conversationId: convId,
      role: "user",
      content: question,
    });

    const conversation = await Conversation.findById(convId);

    // const previousMessages = await getConversationMessages(convId);

    // if (
    //   previousMessages.length === 1 &&
    //   conversation.title === "New Chat"
    // ) {
    //   const newTitle = await generateTitle(question);
    //   await updateConversationTitle(convId, newTitle);
    // }

    const previousMessages = await getConversationMessages(convId);

// 🔥 generate title if conversation still default
if (conversation.title === "New Chat") {
  const newTitle = await generateTitle(question);

  await updateConversationTitle(convId, newTitle);
}

    const result = await askQuestion(
      question,
      previousMessages
    );

    await saveMessage({
      conversationId: convId,
      role: "assistant",
      content: result.answer,
      sources: result.sources,
    });

    res.status(200).json({
      success: true,
      data: {
        ...result,
        conversationId: convId,
      },
    });

  } catch (error) {
    next(error);
  }
});


// ===============================
// STREAM ROUTE (UPDATED FOR RAG)
// ===============================
router.post("/stream", authMiddleware, async (req, res) => {
  try {
    const { question, conversationId } = req.body;

    if (!question) {
      return res.status(400).json({
        success: false,
        message: "Question is required",
      });
    }

    let convId = conversationId;

    if (!convId) {
      const conversation = await Conversation.create({
        userId: req.user.id,
      });

      convId = conversation._id;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    // Save user message
    await saveMessage({
      conversationId: convId,
      role: "user",
      content: question,
    });

    // 🔥 Retrieve document chunks from vector DB
    const retrievedChunks = await retrieveRelevantChunks(question, 5);

    // 🔥 Get conversation history
    const previousMessages = await getConversationMessages(convId);

    const conversationHistory = previousMessages
      .map((msg) => `${msg.role.toUpperCase()}: ${msg.content}`)
      .join("\n");

    // 🔥 Build final RAG prompt
    const prompt = buildPrompt({
      question,
      retrievedChunks,
      conversationHistory,
    });

    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
      }
    );

    const text =
      response.data.candidates?.[0]?.content?.parts?.[0]?.text ||
      "No response generated.";

    let fullText = "";

    const words = text.split(" ");

    // Fake streaming word by word
    for (const word of words) {
      fullText += word + " ";

      res.write(
        `data: ${JSON.stringify({ text: word + " " })}\n\n`
      );

      await new Promise((r) => setTimeout(r, 20));
    }

    // Save assistant response
    await saveMessage({
      conversationId: convId,
      role: "assistant",
      content: fullText,
      sources: retrievedChunks.map((c) => c.text),
    });

    res.write(`data: [DONE]\n\n`);
    res.end();

  } catch (error) {
    console.error("Streaming error:", error);
    res.end();
  }
});

module.exports = router;