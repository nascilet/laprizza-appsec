'use strict';

// Downloads the MongoDB binary of mongodb-memory-server once, before the tests.
// Its postinstall step would do it, but dependencies are installed with --ignore-scripts;
// left to the tests, node --test's parallel processes would all download it at once and
// collide on the download lock.
const { MongoBinary } = require('mongodb-memory-server');

MongoBinary.getPath()
    .then(binary => console.log(`MongoDB for the tests: ${binary}`))
    .catch(error => {
        console.error(error);
        process.exit(1);
    });
