// Jenkins version of .github/workflows/security.yml: the same scanners, versions, gates and
// DefectDojo import. CodeQL and GitHub's dependency review exist only on GitHub; everything
// else runs here.
//
// Agent: label "docker", with the Docker CLI, Node.js 24 and Python 3 (ci/jenkins builds one).
// Optional, each part is skipped without it:
//   SONAR_HOST_URL (global variable) + credential "sonar-token"           SonarQube
//   credential "nvd-api-key"                                              faster NVD download
//   DEFECTDOJO_URL (global variable) + credential "defectdojo-token"      DefectDojo import
pipeline {
    agent { label 'docker' }

    options {
        timeout(time: 120, unit: 'MINUTES')
        timestamps()
        disableConcurrentBuilds(abortPrevious: true)
        buildDiscarder(logRotator(numToKeepStr: '30'))
    }

    triggers {
        // Weekly, so new CVEs in unchanged dependencies are found too.
        cron('H 5 * * 1')
    }

    parameters {
        booleanParam(name: 'DEPENDENCY_CHECK', defaultValue: false,
            description: 'Run OWASP Dependency-Check (slow NVD download); always on the weekly run')
    }

    environment {
        REPORTS = 'security-reports'
        TRIVY = 'aquasec/trivy:0.77.0'
    }

    stages {
        stage('Prepare') {
            steps {
                sh '''
                    mkdir -p "$REPORTS"
                    # Dependency trees for the scanners; install scripts never run
                    (cd backend && npm ci --ignore-scripts --no-audit --no-fund)
                    (cd frontend && npm ci --ignore-scripts --no-audit --no-fund)
                '''
            }
        }

        stage('Secrets - gitleaks') {
            steps {
                sh '''
                    docker run --rm --user "$(id -u):$(id -g)" -v "$PWD":/repo -w /repo \
                      ghcr.io/gitleaks/gitleaks:v8.28.0 \
                      git . --config .gitleaks.toml --redact --no-banner \
                      --report-format json --report-path "$REPORTS/gitleaks.json"
                '''
            }
        }

        stage('Analysis') {
            parallel {
                stage('SAST - Semgrep') {
                    steps {
                        sh '''
                            docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/src -w /src \
                              semgrep/semgrep:1.189.0 semgrep scan --metrics=off \
                              --config p/owasp-top-ten --config p/javascript --config p/nodejs \
                              --config p/expressjs --config p/typescript --config p/dockerfile \
                              --config p/docker-compose --config p/nginx --config p/github-actions \
                              --json-output "$REPORTS/semgrep.json" --severity ERROR --error
                        '''
                    }
                }

                stage('SAST - SonarQube') {
                    when { expression { env.SONAR_HOST_URL } }
                    steps {
                        withCredentials([string(credentialsId: 'sonar-token', variable: 'SONAR_TOKEN')]) {
                            sh '''
                                # The quality gate includes the coverage of new code
                                (cd backend && npm run test:coverage)
                                (cd frontend && npm run test:coverage)
                                docker run --rm --network host --user "$(id -u):$(id -g)" -e SONAR_HOST_URL -e SONAR_TOKEN \
                                  -v "$PWD":/usr/src \
                                  sonarsource/sonar-scanner-cli@sha256:8bb84373f00346f9a579adb7ccb2999f8cd050ab7167fa9ae08a16069de03c84 \
                                  -Dsonar.qualitygate.wait=true
                            '''
                        }
                    }
                }

                stage('SCA - npm audit') {
                    steps {
                        sh '''
                            for component in backend frontend; do
                              (cd "$component" && npm audit --json > "../$REPORTS/npm-audit-$component.json" || true)
                            done
                            (cd backend && npm audit --audit-level=high)
                            (cd frontend && npm audit --audit-level=high)
                        '''
                    }
                }

                stage('SCA - OWASP Dependency-Check') {
                    when { anyOf { triggeredBy 'TimerTrigger'; expression { params.DEPENDENCY_CHECK } } }
                    steps {
                        script {
                            def scan = '''
                                mkdir -p "$HOME/.dependency-check"
                                docker run --rm --user "$(id -u):$(id -g)" -e NVD_API_KEY \
                                  -v "$PWD":/src:ro -v "$HOME/.dependency-check":/usr/share/dependency-check/data \
                                  -v "$PWD/$REPORTS":/report owasp/dependency-check:13.1.0 \
                                  --project LaPrizza --scan /src/backend --scan /src/frontend \
                                  --exclude '**/dist/**' --exclude '**/.angular/**' \
                                  --suppression /src/security/sca/dependency-check-suppressions.xml \
                                  ${NVD_API_KEY:+--nvdApiKey "$NVD_API_KEY"} --nvdMaxRetryCount 20 \
                                  --nvdApiDelay "$([ -n "${NVD_API_KEY:-}" ] && echo 2000 || echo 12000)" \
                                  --format XML --format HTML --out /report --failOnCVSS 7
                            '''
                            // The NVD key only speeds up the download: without it the scan still runs
                            def hasKey = true
                            try {
                                withCredentials([string(credentialsId: 'nvd-api-key', variable: 'NVD_API_KEY')]) { }
                            } catch (Exception missing) {
                                hasKey = false
                            }
                            if (hasKey) {
                                withCredentials([string(credentialsId: 'nvd-api-key', variable: 'NVD_API_KEY')]) { sh scan }
                            } else {
                                sh scan
                            }
                        }
                    }
                }

                stage('IaC - Trivy, Bicep and hadolint') {
                    steps {
                        sh '''
                            # Trivy reads ARM templates, not Bicep: compile the Azure template first
                            docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/src -w /src \
                              mcr.microsoft.com/azure-cli:2.83.0 \
                              az bicep build --file infra/azure/main.bicep --outfile infra/azure/build/main.json
                            trivy() { docker run --rm -v "$PWD":/src:ro -v "$PWD/$REPORTS":/out $TRIVY config \
                              --quiet --ignorefile /src/.trivyignore.yaml "$@" /src; }
                            trivy --format json --output /out/trivy-config.json
                            trivy --severity HIGH,CRITICAL --exit-code 1
                            for file in backend/Dockerfile frontend/Dockerfile planning-service/Dockerfile \
                                infra/azure/proxy/Dockerfile infra/azure/backup/Dockerfile; do
                              echo "hadolint $file"
                              docker run --rm -i -v "$PWD/.hadolint.yaml":/.config/hadolint.yaml:ro \
                                hadolint/hadolint:v2.17.0 < "$file"
                            done
                        '''
                    }
                }
            }
        }

        stage('Containers - Trivy and SBOM') {
            steps {
                sh '''
                    scan() {  # scan <component> <context> <dockerfile>
                      image="laprizza-$1:$BUILD_NUMBER"
                      docker build --file "$3" --tag "$image" "$2"
                      trivy() { docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
                        -v "$PWD":/src:ro -v "$PWD/$REPORTS":/out $TRIVY image --quiet \
                        --ignorefile /src/.trivyignore.yaml --scanners vuln,secret "$@" "$image"; }
                      trivy --format json --output "/out/trivy-$1.json"
                      docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD/$REPORTS":/out \
                        anchore/syft:v1.58.0 "$image" -o "cyclonedx-json=/out/sbom-$1.cdx.json"
                      # Gate: only what can be fixed now (a newer package or base image exists)
                      trivy --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1
                    }
                    scan backend          backend          backend/Dockerfile
                    scan frontend         frontend         frontend/Dockerfile
                    scan planning-service planning-service planning-service/Dockerfile
                    scan azure-proxy      infra            infra/azure/proxy/Dockerfile
                    scan azure-backup     infra            infra/azure/backup/Dockerfile
                '''
            }
        }

        stage('DAST - OWASP ZAP and pentest') {
            steps {
                sh '''
                    security/dast/stack.sh up
                    (cd frontend && npx playwright install chromium)
                    node security/dast/csp-smoke.mjs "$PWD/frontend" "$PWD/infra/.env"
                    security/dast/zap-baseline.sh
                    security/dast/zap-api-scan.sh
                    node security/pentest/pentest.mjs infra/.env "$REPORTS/pentest-results.md"
                '''
            }
            post {
                always {
                    sh '''
                        security/dast/stack.sh down || true
                        cp -r security/reports/zap "$REPORTS"/ || true
                    '''
                }
            }
        }
    }

    post {
        always {
            archiveArtifacts artifacts: "${REPORTS}/**", allowEmptyArchive: true
            script {
                if (env.DEFECTDOJO_URL) {
                    withCredentials([string(credentialsId: 'defectdojo-token', variable: 'DEFECTDOJO_TOKEN')]) {
                        sh '''
                            python3 security/defectdojo/upload_reports.py --reports "$REPORTS" \
                              --product LaPrizza --engagement "Jenkins ${BRANCH_NAME:-main}" \
                              --commit "$GIT_COMMIT" --branch "${BRANCH_NAME:-main}" --build "$BUILD_NUMBER"
                        '''
                    }
                } else {
                    echo 'DefectDojo skipped - set DEFECTDOJO_URL and the defectdojo-token credential.'
                }
            }
        }
    }
}
