import { DataTypes } from 'sequelize';
import { up as migrateGameVersionsPublication } from '../migrations/20261208_add_game_versions_published.js';
import { up as migrateGameVersionsServerAddress } from '../migrations/20261208_add_game_versions_server_address.js';
import { up as migrateGameVersionsBackground } from '../migrations/20261209_add_game_versions_background.js';
import { up as migrateGameModDescription } from '../migrations/20261211_add_game_mod_description.js';
import { up as migrateGameModSource } from '../migrations/20261211_add_game_mod_source_url.js';
import { up as migrateGamePublicationSeason } from '../migrations/20261211_add_game_publication_season.js';
import { up as migrateGamePublicationSettings } from '../migrations/20261211_add_game_publication_settings.js';
import { up as migrateGameModMetadata } from '../migrations/20261214_add_game_mod_metadata.js';
import { up as migrateGameGraphicsVariants } from '../migrations/20261214_add_game_graphics_variants.js';
import { up as migrateNewsReporterId } from '../migrations/20261217_add_news_reporter_id.js';
import { up as migrateSessionTokenLength } from '../migrations/20261217_expand_session_jwt.js';
import { db, loadModels, models } from '../models/index.js';
import { FK_DEFINITIONS, SEED_ORDER } from './databaseBootstrapConfig.js';

async function ensureForeignKeyConstraints() {
    const qi = db.getQueryInterface();
    const dbName = db.config?.database || db.options?.database;

    const fkExists = async (constraintName, tableName) => {
        const [rows] = await db.query(
            `SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
             WHERE CONSTRAINT_SCHEMA = :db
               AND CONSTRAINT_NAME = :name
               AND TABLE_NAME = :table
               AND CONSTRAINT_TYPE = 'FOREIGN KEY'
             LIMIT 1`,
            { replacements: { db: dbName, name: constraintName, table: tableName } }
        );
        return rows.length > 0;
    };

    const addFK = async (constraintName, table, fields, referencedTable, referencedFields, opts = {}) => {
        try {
            if (await fkExists(constraintName, table)) return;
            await qi.addConstraint(table, {
                name: constraintName,
                type: 'FOREIGN KEY',
                fields,
                references: { table: referencedTable, field: referencedFields[0] },
                onUpdate: opts.onUpdate || 'CASCADE',
                onDelete: opts.onDelete || 'SET NULL',
            });
            console.log(`[fk] Creado: ${constraintName}`);
        } catch (err) {
            console.warn(`[fk] ${constraintName} no se pudo crear (no critico): ${err.message}`);
        }
    };

    for (const fk of FK_DEFINITIONS) {
        await addFK(
            fk.name,
            fk.table,
            fk.fields,
            fk.referencedTable,
            fk.referencedFields,
            fk.options || {}
        );
    }

    console.log('[fk] Verificacion de foreign keys completada.');
}

async function runModelSeeds() {
    const seeded = new Set();
    for (const modelName of SEED_ORDER) {
        const model = models[modelName];
        //loggear que esta corriendo seed
        console.log(`[seed] Corriendo seed para el modelo: ${modelName}`);
        if (model && typeof model.seed === 'function') {
            await model.seed();
            seeded.add(modelName);
        }
    }

    for (const modelName of Object.keys(models)) {
        if (seeded.has(modelName)) continue;
        const model = models[modelName];
        if (typeof model.seed === 'function') {
            await model.seed();
        }
    }
}

export async function initializeDatabase() {
    let dbConnection = false;
    let dbMessage = '';

    try {
        await loadModels();
        await db.authenticate();
        await models.GameVersions.sync();
        await migrateGameGraphicsVariants(db.getQueryInterface(), DataTypes);
        await models.GameMods.sync();
        await migrateGameModMetadata(db.getQueryInterface(), DataTypes);
        await migrateGameModDescription(db.getQueryInterface(), DataTypes);
        await migrateGameModSource(db.getQueryInterface(), DataTypes);
        await models.GamePublications.sync();
        await migrateGamePublicationSeason(db.getQueryInterface(), DataTypes);
        await migrateGamePublicationSettings(db.getQueryInterface(), DataTypes);
        await migrateGameVersionsPublication(db.getQueryInterface(), DataTypes);
        await migrateGameVersionsServerAddress(db.getQueryInterface(), DataTypes);
        await migrateGameVersionsBackground(db.getQueryInterface(), DataTypes);
        const environment = String(process.env.NODE_ENV || '').trim().toLowerCase();
        if (environment !== 'production') {
            const syncOptions = environment === 'developmentHard'
                ? { alter: true, force: false }
                : { alter: false, force: false };

            await db.sync(syncOptions);
        }
        await models.UserGameUuids.sync();
        await models.LauncherVersions.sync();
        await migrateNewsReporterId(db.getQueryInterface(), DataTypes);
        await migrateSessionTokenLength(db.getQueryInterface(), DataTypes);
        // await ensureForeignKeyConstraints();
        // await runModelSeeds();
        dbConnection = true;
        dbMessage = 'Base de datos conectada correctamente';
    } catch (error) {
        dbConnection = false;
        dbMessage = `Error al conectar a la base de datos: ${error.message}`;
    }

    return { dbConnection, dbMessage };
}
