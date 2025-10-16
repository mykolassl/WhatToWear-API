async function findOrCreateUser(provider, providerId, profile) {
    const res = await pool.query(
        "SELECT * FROM users WHERE provider = $1 AND provider_id = $2",
        [provider, providerId]
    );

    if (res.rows.length > 0) {
        return res.rows[0];
    }

    const newUser = await pool.query(
        "INSERT INTO users (username, email, provider, provider_id) VALUES ($1, $2, $3, $4) RETURNING *",
        [profile.displayName, profile.emails[0].value, provider, providerId]
    );

    return newUser.rows[0];
}

app.post("/register", async (req, res) => {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
        return res.status(400).json({ message: "All fields are required" });
    }

    try {
        await registerUser(username, email, password);
        res.json({ message: "User registered successfully" });
    } catch (error) {
        if (error.code === "23505") {
            return res.status(400).json({ message: "User already exists" });
        }

        console.error("Error during registration:", error);
        res.status(500).json({ message: "Internal server error" });
    }
});

passport.use(
    new LocalStrategy(async (username, password, done) => {
        try {
            const res = await pool.query(
                "SELECT * FROM users WHERE username = $1 AND provider = $2",
                [username, "local"]
            );
            const user = res.rows[0];

            if (!user)
                return done(null, false, {
                    message: "Incorrect username or password",
                });

            const isMatch = await bcrypt.compare(password, user.password);
            return isMatch
                ? done(null, user)
                : done(null, false, {
                      message: "Incorrect username or password",
                  });
        } catch (error) {
            return done(error);
        }
    })
);

passport.use(
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            callbackURL: "/auth/google/callback",
        },
        async (accessToken, refreshToken, profile, done) => {
            try {
                const user = await findOrCreateUser(
                    "google",
                    profile.id,
                    profile
                );

                done(null, user);
            } catch (error) {
                done(error);
            }
        }
    )
);
