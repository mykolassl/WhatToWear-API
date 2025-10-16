app.post("/api/save-history", ensureAuthenticated, async (req, res) => {
    const { prompt, response } = req.body;

    if (!prompt || !response) {
        return res
            .status(400)
            .json({ message: "Prompt and response are required" });
    }

    try {
        const { id: userId } = req.user;
        await pool.query(
            "INSERT INTO generation_history (user_id, prompt, response) VALUES ($1, $2, $3)",
            [userId, prompt, response]
        );
        res.json({ message: "History saved successfully" });
    } catch (error) {
        console.error("Error saving history:", error);
        res.status(500).json({ message: "Internal server error" });
    }
});

app.post("/api/chatgpt", async (req, res) => {
    // const { weatherData, userPreferences, date } = req.body;
    const weatherData = req.body.weatherData;
    let unregisteredPreferences = req.body.userPreferences;
    const date = req.body.date;
    let registeredPreferences = {};
    try {
        if (req.isAuthenticated()) {
            const { id: userId } = req.user;
            const userResult = await pool.query(
                "SELECT preferences FROM users WHERE id = $1",
                [userId]
            );
            registeredPreferences = userResult.rows[0]?.preferences || {};
        }
        const userPreferences = {
            ...registeredPreferences, // Registered user's preferences take priority
            ...unregisteredPreferences, // Fallback to unregistered preferences
        };
        chatResponse = await chatGPTPrompt(weatherData, userPreferences, date);

        const responseText = chatResponse.data.choices[0].message.content;
        const cleanedResponse = responseText
            .replace(/^```json\n/, "")
            .replace(/\n```$/, "");

        const jsonObject = JSON.parse(cleanedResponse);

        const clothingItems = jsonObject.clothes;

        const imageGenerationResponse = await dallePrompt(clothingItems);

        const imageUrl = imageGenerationResponse.data.data[0].url;

        if (req.isAuthenticated()) {
            const { id: userId } = req.user;
            try {
                await pool.query(
                    "INSERT INTO generation_history (user_id, prompt, response) VALUES ($1, $2, $3)",
                    [
                        userId,
                        JSON.stringify({
                            weatherData,
                            userPreferences,
                            date,
                        }),
                        cleanedResponse,
                    ]
                );
            } catch (error) {
                console.error("Error saving history:", error);
            }
        }

        res.json({
            clothingRecommendation: jsonObject,
            imageUrl: imageUrl,
        });
    } catch (error) {
        console.error("Error fetching ChatGPT response:", error);
        res.status(500).send("Error fetching ChatGPT response");
    }
});
