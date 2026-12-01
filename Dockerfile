FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /src
COPY backend/pom.xml backend/pom.xml
COPY index.html app.mjs motion.mjs styles.css workspace.mjs locations.mjs ./
COPY backend/src backend/src
RUN mvn -B -ntp -f backend/pom.xml package

FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /src/backend/target/q-api-0.1.0.jar /app/q-api.jar
COPY backend/certs/supabase-root.crt /app/certs/supabase-root.crt
USER 10001:10001
ENTRYPOINT ["java", "-jar", "/app/q-api.jar"]
