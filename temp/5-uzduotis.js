const express = require("express");
const passport = require("./authConfig");
const flash = require("connect-flash");

const app = express();

// Middleware setup
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(flash());
app.use(passport.initialize());
app.use(passport.session());

// Helper functions to reduce complexity
async function fetchUserPreferences(userId) {
    if (!userId) return {};

    try {
        const userResult = await pool.query(
            "SELECT preferences FROM users WHERE id = $1",
            [userId]
        );
        return userResult.rows[0]?.preferences || {};
    } catch (error) {
        console.error("Error fetching user preferences:", error);
        return {};
    }
}

function parseClothingResponse(responseText) {
    const cleanedResponse = responseText
        .replace(/^```json\n/, "")
        .replace(/\n```$/, "");
    return JSON.parse(cleanedResponse);
}

async function saveGenerationHistory(
    userId,
    weatherData,
    userPreferences,
    date,
    response
) {
    if (!userId) return;

    try {
        await pool.query(
            "INSERT INTO generation_history (user_id, prompt, response) VALUES ($1, $2, $3)",
            [
                userId,
                JSON.stringify({ weatherData, userPreferences, date }),
                response,
            ]
        );
    } catch (error) {
        console.error("Error saving history:", error);
    }
}

// Main endpoint
app.post("/api/chatgpt", async (req, res) => {
    const { weatherData, userPreferences: unregisteredPrefs, date } = req.body;

    try {
        // Get user ID if authenticated
        const userId = req.isAuthenticated() ? req.user.id : null;

        // Fetch and merge preferences
        const registeredPrefs = await fetchUserPreferences(userId);
        const userPreferences = {
            ...registeredPrefs,
            ...unregisteredPrefs,
        };
        // Generate clothing recommendation
        const chatResponse = await chatGPTPrompt(
            weatherData,
            userPreferences,
            date
        );
        const responseText = chatResponse.data.choices[0].message.content;
        const jsonObject = parseClothingResponse(responseText);

        // Generate image
        const clothingItems = jsonObject.clothes;
        const imageGenerationResponse = await dallePrompt(clothingItems);
        const imageUrl = imageGenerationResponse.data.data[0].url;

        // Save history for authenticated users
        const cleanedResponse = responseText
            .replace(/^```json\n/, "")
            .replace(/\n```$/, "");
        await saveGenerationHistory(
            userId,
            weatherData,
            userPreferences,
            date,
            cleanedResponse
        );

        // Send response
        res.json({
            clothingRecommendation: jsonObject,
            imageUrl: imageUrl,
        });
    } catch (error) {
        console.error("Error fetching ChatGPT response:", error);
        res.status(500).send("Error fetching ChatGPT response");
    }
});
